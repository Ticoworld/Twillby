import json,os,time
from owner_devnet_fixture import rpc,ROOT,RPC,exclusive,save
os.umask(0o077)
owner,provider=rpc(RPC,'node_info'),rpc(18315,'node_info')
path=exclusive('channel-confirmation-r1')
for _ in range(18):
    left=[c for c in rpc(RPC,'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==provider['pubkey']]
    right=[c for c in rpc(18315,'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==owner['pubkey']]
    if len(left)==len(right)==1 and all(c['state']['state_name']=='ChannelReady' for c in left+right):break
    rpc(8114,'generate_block');time.sleep(.6)
assert len(left)==len(right)==1 and all(c['state']['state_name']=='ChannelReady' for c in left+right)
record={'stage':'both-peers-ready','network':'isolated-devnet','channelId':left[0]['channel_id'],'ownerKey':owner['pubkey'],'providerKey':provider['pubkey'],'owner':{k:left[0].get(k) for k in ['local_balance','remote_balance','funding_tx_outpoint','pending_tlcs']},'provider':{k:right[0].get(k) for k in ['local_balance','remote_balance','funding_tx_outpoint','pending_tlcs']}}
save(path,record);print(json.dumps(record))
