import json,re
from owner_devnet_fixture import rpc,ROOT,RPC
owner=rpc(RPC,'node_info');provider=rpc(18315,'node_info')
result={}
for label,port,peer in [('owner',RPC,provider['pubkey']),('provider',18315,owner['pubkey'])]:
    peers=rpc(port,'list_peers',operator=True)['peers']
    channels=rpc(port,'list_channels',[{'include_closed':True}])['channels']
    result[label]={'peerConnected':any(p.get('pubkey')==peer for p in peers),'matchingChannels':[{'id':c['channel_id'],'state':c['state']} for c in channels if c['pubkey']==peer]}
log=(ROOT/'native.log').read_text(encoding='utf-8',errors='replace')
result['diagnosticMarkers']={term:len(re.findall(term,log,re.I)) for term in ['peer not found','not connected','insufficient','funding.*error','open.*channel.*error','authorization.*failed']}
print(json.dumps(result))
