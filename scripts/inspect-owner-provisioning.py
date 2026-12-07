"""Read-only current funding state; never replays transfer/open/payment."""
import json
from owner_devnet_fixture import rpc,ROOT,RPC,GENESIS

owner=rpc(RPC,'node_info')
faucet=rpc(18314,'node_info')
if owner['chain_hash']!=GENESIS or faucet['chain_hash']!=GENESIS:
    raise RuntimeError('Wrong fixture network')
result={'network':'isolated-devnet'}
for label,info in [('owner',owner),('faucet',faucet)]:
    search={'script':info['default_funding_lock_script'],'script_type':'lock','script_search_mode':'exact'}
    cells=rpc(8114,'get_cells',[search,'asc','0x64'])['objects']
    result[label]={'liveCells':len(cells),'capacityShannons':str(sum(int(c['output']['capacity'],16) for c in cells)),'historyCount':len(rpc(8114,'get_transactions',[search,'asc','0x64'])['objects'])}
pool=rpc(8114,'get_raw_tx_pool',[False])
result['poolCounts']={name:len(pool.get(name,[])) for name in ['pending','proposed']}
result['tip']=rpc(8114,'get_tip_block_number')
print(json.dumps(result))
