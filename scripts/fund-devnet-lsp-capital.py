#!/usr/bin/env python3
"""One bounded development-capital transfer; no historical channel intervention."""
import argparse,importlib.util,json,os,pathlib,re,subprocess,urllib.request
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-devnet')
OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
REPO=pathlib.Path(__file__).resolve().parents[1]
GENESIS='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'

def rpc(port,method,params,role=None):
 headers={'Content-Type':'application/json'}
 if role:headers['Authorization']='Bearer '+(ROOT/'secrets'/(role+'.biscuit')).read_text().strip()
 with urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),headers),timeout=20) as response:b=json.load(response)
 if b.get('error'):raise RuntimeError('Development chain observation rejected')
 return b['result']

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--fund-exact-devnet-lsp',action='store_true');args=parser.parse_args()
 if not args.fund_exact_devnet_lsp:parser.error('Explicit development capital authorization required')
 os.umask(0o077);assert rpc(8114,'get_block_hash',['0x0'])==GENESIS
 node=rpc(18316,'node_info',[],'observer');assert node['chain_hash']==GENESIS and node['pubkey']=='03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187'
 spec=importlib.util.spec_from_file_location('address',REPO/'scripts/ckb-address-from-lock.py');address=importlib.util.module_from_spec(spec);spec.loader.exec_module(address);lock=node['default_funding_lock_script'];destination=address.encode('ckt',b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([address.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:]))
 cli='/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli';decoded=json.loads(subprocess.run([cli,'--output-format','json','util','address-info','--address',destination],capture_output=True,text=True,check=True).stdout);assert decoded['lock_script']==lock
 path=ROOT/'lsp-onchain-topup-r1.json';record={'network':'isolated-devnet','genesis':GENESIS,'destination':destination,'lock':lock,'capacityShannons':'50000000000','maximumFeeShannons':'1000000','purpose':'Replenish shared LSP channel-opening capital; not member earnings or spendable balance','dispatchClaimed':True,'retainedKeysChanged':False,'state':'dispatching'}
 with path.open('x') as out:json.dump(record,out,indent=2);out.flush();os.fsync(out.fileno())
 result=subprocess.run([cli,'--url','http://127.0.0.1:8114','--output-format','json','wallet','transfer','--privkey-path',str(OLD/'tests/nodes/1/ckb/plain_key'),'--to-address',destination,'--capacity','500','--fee-rate','1000','--max-tx-fee','0.01'],cwd=OLD,capture_output=True,text=True,timeout=120)
 hashes=re.findall(r'0x[0-9a-f]{64}',result.stdout);record.update(state='submitted' if result.returncode==0 and len(hashes)==1 else 'ambiguous',transactionHash=hashes[0] if len(hashes)==1 else None,exitCode=result.returncode);path.write_text(json.dumps(record,indent=2));print(json.dumps(record))
if __name__=='__main__':main()
