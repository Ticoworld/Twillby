#!/usr/bin/env python3
"""Review the exact unsigned member-funded Pudge opening. Read-only."""

import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen


GENESIS = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
FUNDING_LOCK = '0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c'
MEMBER_CONTRIBUTION = 10_000_000_000
LSP_CONTRIBUTION = 20_000_000_000
MAX_FEE = 1_000_000


def rpc(method, params):
    request = Request(
        'https://testnet.ckbapp.dev/',
        data=json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}).encode(),
        headers={'Content-Type': 'application/json'},
    )
    with urlopen(request, timeout=20) as response:
        payload = json.load(response)
    if 'result' not in payload:
        raise SystemExit(f'Pudge RPC rejected {method}')
    return payload['result']


def point_key(point):
    return point['tx_hash'], int(point['index'], 16)


def require(condition, explanation):
    if not condition:
        raise SystemExit(explanation)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('unsigned', type=Path)
    parser.add_argument('--member-lock', required=True, type=Path)
    parser.add_argument('--lsp-lock', required=True, type=Path)
    parser.add_argument('--eligible-member-cells', required=True, type=Path,
                        help='JSON array of independently reviewed CKB outpoints')
    args = parser.parse_args()
    transaction = json.loads(args.unsigned.read_text(encoding='utf-8-sig'))
    locks = [json.loads(path.read_text(encoding='utf-8-sig')) for path in (args.member_lock, args.lsp_lock)]
    member_cells = {point_key(point) for point in json.loads(args.eligible_member_cells.read_text(encoding='utf-8-sig'))}
    require(locks[0] != locks[1] and member_cells, 'Review requires separate funding locks and explicit member inputs')
    require(rpc('get_block_hash', ['0x0']) == GENESIS, 'Pudge genesis differs')

    inputs = [0, 0]
    seen = set()
    approved = []
    for item in transaction['inputs']:
        point = item['previous_output']
        key = point_key(point)
        require(key not in seen and int(item['since'], 16) == 0, 'Unexpected or duplicate funding input')
        seen.add(key)
        result = rpc('get_live_cell', [point, True, True])
        require(result['status'] == 'live', f'Funding input is no longer live: {key}')
        cell = result['cell']
        output = cell['output']
        require(not output['type'] and cell['data']['content'] == '0x', f'Funding input is not plain CKB: {key}')
        require(output['lock'] in locks, f'Funding input has an unknown lock: {key}')
        side = locks.index(output['lock'])
        require(side == 1 or key in member_cells, f'Member input was not selected for this opening: {key}')
        capacity = int(output['capacity'], 16)
        inputs[side] += capacity
        approved.append({'side': ('member', 'lsp')[side], 'outpoint': point, 'capacity_shannons': capacity})

    funding, *change = transaction['outputs']
    require(funding['lock']['code_hash'] == FUNDING_LOCK and funding['lock']['hash_type'] == 'type', 'Unexpected funding lock')
    require(len(transaction['outputs_data']) == len(transaction['outputs'])
            and all(data == '0x' for data in transaction['outputs_data'])
            and all(not output['type'] for output in transaction['outputs']), 'Unexpected asset or data in outputs')
    capacity = int(funding['capacity'], 16)
    require(capacity == MEMBER_CONTRIBUTION + LSP_CONTRIBUTION, 'Funding output differs from 300 CKB')
    remaining = [0, 0]
    for output in change:
        require(output['lock'] in locks, 'Unexpected change destination')
        remaining[locks.index(output['lock'])] += int(output['capacity'], 16)
    member_fee = inputs[0] - remaining[0] - MEMBER_CONTRIBUTION
    lsp_fee = inputs[1] - remaining[1] - LSP_CONTRIBUTION
    require(member_fee >= 0 and lsp_fee >= 0 and member_fee + lsp_fee <= MAX_FEE, 'Funding charges exceed reviewed limits')
    print(json.dumps({'inputs': approved, 'channel_shannons': capacity,
                      'member_change_shannons': remaining[0], 'member_fee_shannons': member_fee,
                      'lsp_change_shannons': remaining[1], 'lsp_fee_shannons': lsp_fee,
                      'total_fee_shannons': member_fee + lsp_fee}, indent=2))


if __name__ == '__main__':
    main()
