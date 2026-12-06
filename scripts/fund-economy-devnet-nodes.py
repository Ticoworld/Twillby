#!/usr/bin/env python3
"""One-shot 500 CKB devnet provisioning per fresh economy identity.

Uses the retained devnet faucet wallet through ckb-cli's file signer. It does not
copy or export that key. Exclusive receipts prevent automatic transfer replay.
"""
import argparse,importlib.util,json,os,pathlib,subprocess,urllib.request
from datetime import datetime,timezone
BASE=pathlib.Path('/home/timot/twillby-work/tw-wo004-economy')
OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
CLI='/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli'
CHAIN='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
def rpc(port,method,params):
    q=urllib.request.Request(f'http://127.0.0.1:{port}',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'})
    with urllib.request.urlopen(q,timeout=8) as r:body=json.load(r)
    if body.get('error'):raise RuntimeError('devnet inspection rejected')
    return body['result']
def main():
    p=argparse.ArgumentParser();p.add_argument('--fund-fresh-isolated-devnet-accounts',action='store_true');p.add_argument('--role',choices=['all','member-external','provider-b'],default='all');p.add_argument('--retry-confirmed-absent',action='store_true');args=p.parse_args()
    if not args.fund_fresh_isolated_devnet_accounts:p.error('explicit devnet funding flag required')
    if rpc(8114,'get_block_hash',['0x0'])!=CHAIN:raise RuntimeError('wrong chain')
    script=BASE/'ckb-address-from-lock.py'
    spec=importlib.util.spec_from_file_location('address',script);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    os.umask(0o077);(BASE/'receipts').mkdir(exist_ok=True,mode=0o700)
    for name,port in [('member-external',18414),('provider-b',18415)]:
        if args.role not in ('all',name):continue
        info=rpc(port,'node_info',[])
        if info['chain_hash']!=CHAIN:raise RuntimeError('wrong account network')
        lock=info['default_funding_lock_script']
        payload=b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([module.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:])
        address=module.encode('ckt',payload)
        path=BASE/'receipts'/f'{name}-provisioning.json'
        if path.exists():
            previous=json.loads(path.read_text())
            if not args.retry_confirmed_absent or previous.get('stage')!='ambiguous' or previous.get('transactionHash') is not None:raise RuntimeError('existing provisioning record preserved')
            history=rpc(8114,'get_transactions',[{'script':lock,'script_type':'lock','script_search_mode':'exact'},'asc','0x64'])
            pending=rpc(8114,'get_raw_tx_pool',[False])
            if history.get('objects') or pending.get('pending') or pending.get('proposed'):raise RuntimeError('prior provisioning cannot be proven absent')
            path=path.with_name(name+'-provisioning-retry-1.json')
        record={'network':'isolated-devnet','chainHash':CHAIN,'role':name,'destinationLock':lock,'destinationAddress':address,'amountShannons':'50000000000','maxFeeCKB':'0.01','stage':'dispatch-claimed','createdAt':datetime.now(timezone.utc).isoformat()}
        with path.open('x') as f:json.dump(record,f,indent=2);f.flush();os.fsync(f.fileno())
        result=subprocess.run([CLI,'--url','http://127.0.0.1:8114','--output-format','json','wallet','transfer','--privkey-path',str(OLD/'tests/nodes/1/ckb/plain_key'),'--to-address',address,'--capacity','500','--fee-rate','1000','--max-tx-fee','0.01'],cwd=OLD,capture_output=True,text=True,timeout=120)
        # CLI output is a public transaction hash. Suppress stderr and all
        # unexpected output, retaining ambiguity rather than retrying.
        import re
        hashes=re.findall(r'0x[0-9a-f]{64}',result.stdout)
        record.update({'stage':'submitted' if result.returncode==0 and len(hashes)==1 else 'ambiguous','transactionHash':hashes[0] if len(hashes)==1 else None,'signerExitCode':result.returncode})
        with path.open('w') as f:json.dump(record,f,indent=2);f.flush();os.fsync(f.fileno())
        print(json.dumps(record))
        if record['stage']!='submitted':raise RuntimeError('funding response unresolved; inspect receipt before any action')
if __name__=='__main__':main()
