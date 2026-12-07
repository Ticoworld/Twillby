import runpy,json,os
m=runpy.run_path('/home/timot/twillby-work/provision-earned-account.py');rpc,root=m['rpc'],m['ROOT'];opening=json.loads((root/'public-opening-r1.json').read_text());assert opening['state']=='acknowledged';path=root/'public-provider-acceptance-r1.json';record={'network':'isolated-devnet','state':'acceptance-claimed','temporaryChannelId':opening['result']['temporary_channel_id'],'providerFundingShannons':'20000000000','reason':'Owner funds only its 100 CKB reserve; explicit provider admission for zero initial payment balance'}
with path.open('x') as output:json.dump(record,output);output.flush();os.fsync(output.fileno())
try:record.update(state='acknowledged',result=rpc(18315,'accept_channel',[{'temporary_channel_id':record['temporaryChannelId'],'funding_amount':'0x4a817c800'}],True))
except Exception as error:record.update(state='ambiguous',errorType=type(error).__name__)
path.write_text(json.dumps(record));print(json.dumps(record))
