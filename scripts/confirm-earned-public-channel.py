import runpy,time,json
m=runpy.run_path('/home/timot/twillby-work/provision-earned-account.py');rpc,root=m['rpc'],m['ROOT'];opening=json.loads((root/'public-opening-r1.json').read_text());assert opening['state']=='acknowledged'
for _ in range(20):
 left=[c for c in rpc(18420,'list_channels',[{'only_pending':False}])['channels'] if c['pubkey']==opening['providerKey'] and c['is_public']]
 right=[c for c in rpc(18315,'list_channels',[{'only_pending':False}])['channels'] if c['pubkey']==opening['ownerKey'] and c['is_public']]
 if len(left)==len(right)==1 and all(c['state']['state_name']=='ChannelReady' for c in left+right):break
 rpc(8114,'generate_block');time.sleep(.5)
assert len(left)==len(right)==1 and all(c['state']['state_name']=='ChannelReady' for c in left+right)
assert int(left[0]['local_balance'],16)==0
record={'network':'isolated-devnet','state':'ready-zero-initial-offchain-balance','ownerKey':opening['ownerKey'],'providerKey':opening['providerKey'],'channelId':left[0]['channel_id'],'outpoint':left[0]['channel_outpoint'],'ownerLocalShannons':str(int(left[0]['local_balance'],16)),'providerLocalShannons':str(int(right[0]['local_balance'],16)),'ownerOnchainBootstrapShannons':'50000000000','ownerChannelFundingShannons':'10000000000','retainedSignersChanged':False}
with (root/'public-channel-confirmed-r1.json').open('x') as output:json.dump(record,output)
print(json.dumps(record))
