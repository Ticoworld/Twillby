import runpy,json,os
m=runpy.run_path('/home/timot/twillby-work/provision-earned-account.py');rpc,root=m['rpc'],m['ROOT'];owner,provider=rpc(18420,'node_info'),rpc(18315,'node_info');channels=rpc(18420,'list_channels',[{'include_closed':True}])['channels'];assert len(channels)==1 and channels[0]['state']['state_name']=='ChannelReady' and int(channels[0]['local_balance'],16)==0 and not channels[0]['is_public']
path=root/'public-opening-r1.json';record={'network':'isolated-devnet','state':'opening-dispatch-claimed','ownerKey':owner['pubkey'],'providerKey':provider['pubkey'],'previousPrivateChannel':channels[0]['channel_id'],'reason':'Existing private recipient channel is absent from sender graph; a public qualification route permits native multi-hop reward construction without injecting a router','ownerFundingShannons':'10000000000'}
with path.open('x') as output:json.dump(record,output);output.flush();os.fsync(output.fileno())
try:record.update(state='acknowledged',result=rpc(18420,'open_channel',[{'pubkey':provider['pubkey'],'funding_amount':'0x2540be400','public':True}],True))
except Exception as error:record.update(state='ambiguous',errorType=type(error).__name__)
path.write_text(json.dumps(record));print(json.dumps(record))
