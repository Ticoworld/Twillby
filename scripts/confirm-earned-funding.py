import runpy,time,json,pathlib
m=runpy.run_path('/home/timot/twillby-work/provision-earned-account.py');rpc=m['rpc'];root=m['ROOT'];funding=json.loads((root/'funding-r1.json').read_text())
for _ in range(18):
 tx=rpc(8114,'get_transaction',[funding['hash']])
 if tx['tx_status']['status']=='committed':break
 rpc(8114,'generate_block');time.sleep(.4)
assert tx['tx_status']['status']=='committed'
with (root/'funding-confirmed-r1.json').open('x') as output:json.dump({'network':'isolated-devnet','hash':funding['hash'],'status':'committed'},output)
print(json.dumps({'funding':'committed','hash':funding['hash']}))
