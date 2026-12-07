import json,pathlib,urllib.request,datetime
root=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge');ready=json.loads((root/'readiness-r1.json').read_text());lock=ready['nodes'][0]['info']['default_funding_lock_script'];txid='0xc55d58f4cd7608fba8b8fd959a1c387242769fc8155810a1b2e5826049ff7bdd'
def rpc(method,params):
 with urllib.request.urlopen(urllib.request.Request('http://172.23.32.1:18116/',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'}),timeout=20) as response:b=json.load(response)
 assert not b.get('error');return b['result']
assert rpc('get_block_hash',['0x0'])==ready['genesis'];tx=rpc('get_transaction',[txid,'0x2']);assert tx and tx['tx_status']['status']=='committed'
owned=[(i,o) for i,o in enumerate(tx['transaction']['outputs']) if o['lock']==lock];assert len(owned)==1 and int(owned[0][1]['capacity'],16)==1000000000000
live=rpc('get_live_cell',[{'tx_hash':txid,'index':hex(owned[0][0])},True]);assert live['status']=='live' and live['cell']['output']['lock']==lock
record={'network':'pudge-testnet','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'faucetAddress':ready['nodes'][0]['faucetAddress'],'transactionHash':txid,'transaction':tx,'liveOwnedOutput':live,'ownedOutputIndex':owned[0][0],'realMoneySpent':False}
with (root/'faucet-r1.json').open('x') as f:json.dump(record,f,indent=2)
print(json.dumps({'faucetTransaction':txid,'committed':True,'ownedLiveCapacityCKB':10000,'channelsFunded':False}))
