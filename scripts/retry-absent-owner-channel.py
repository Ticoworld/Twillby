"""One retry only after independently proving the first channel attempt absent."""
import json, os, urllib.request
from owner_devnet_fixture import rpc, ROOT, RPC, GENESIS, exclusive, save
os.umask(0o077)
prior=json.loads((ROOT/'opening.json').read_text(encoding='utf-8'))
owner,provider=rpc(RPC,'node_info'),rpc(18315,'node_info')
assert prior['stage']=='ambiguous' and owner['chain_hash']==provider['chain_hash']==GENESIS
for port,peer in [(RPC,provider['pubkey']),(18315,owner['pubkey'])]:
    assert not [c for c in rpc(port,'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==peer]
    assert any(p['pubkey']==peer for p in rpc(port,'list_peers',operator=True)['peers'])
pool=rpc(8114,'get_raw_tx_pool',[False]);assert not pool.get('pending') and not pool.get('proposed')
assert rpc(8114,'get_indexer_tip')['block_number']==rpc(8114,'get_tip_block_number')
search={'script':owner['default_funding_lock_script'],'script_type':'lock','script_search_mode':'exact'}
history=rpc(8114,'get_transactions',[search,'asc','0x64'])['objects']
assert len(history)==1 and history[0]['tx_hash']==json.loads((ROOT/'funding-confirmation-r1.json').read_text(encoding='utf-8'))['transactionHash']
path=exclusive('opening-confirmed-absent-retry-r1')
record={'network':'isolated-devnet','stage':'dispatch-claimed','ownerKey':owner['pubkey'],'providerKey':provider['pubkey'],'ownerFundingShannons':'20000000000','absence':{'bothPeerChannels':0,'bothPeersConnected':True,'poolTransactions':0,'ownerHistoryOnlyFunding':True,'indexerAtTip':True}}
save(path,record)
credential=(ROOT/'channel-operator.biscuit').read_text(encoding='utf-8').strip()
request=urllib.request.Request(f'http://127.0.0.1:{RPC}',json.dumps({'jsonrpc':'2.0','id':1,'method':'open_channel','params':[{'pubkey':provider['pubkey'],'funding_amount':'0x4a817c800','public':False}]}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+credential})
with urllib.request.urlopen(request,timeout=30) as response: body=json.load(response)
if body.get('error'):
    with path.with_suffix('.private-error').open('x',encoding='utf-8') as output:json.dump(body['error'],output)
    record.update(stage='rejected',errorCode=body['error'].get('code'),errorMessage=body['error'].get('message'))
else:record.update(stage='opening-acknowledged',result=body['result'])
save(path,record)
print(json.dumps(record))
