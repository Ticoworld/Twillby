import json,time
from owner_devnet_fixture import rpc,ROOT,GENESIS
if rpc(8114,'get_block_hash',['0x0'])!=GENESIS:
    raise RuntimeError('Wrong network')
funding=json.loads((ROOT/'funding-confirmed-absent-retry-r1.json').read_text(encoding='utf-8'))
tx=funding['transactionHash']
status=rpc(8114,'get_transaction',[tx])
if status['tx_status']['status']!='committed':
    for _ in range(6):
        rpc(8114,'generate_block')
    for _ in range(20):
        status=rpc(8114,'get_transaction',[tx])
        if status['tx_status']['status']=='committed':
            break
        time.sleep(.2)
if status['tx_status']['status']!='committed':
    raise RuntimeError('Funding remains unresolved; no repeated transfer')
record={'network':'isolated-devnet','transactionHash':tx,'status':'committed','blockHash':status['tx_status']['block_hash']}
with (ROOT/'funding-confirmation-r1.json').open('x',encoding='utf-8') as output:
    json.dump(record,output,indent=2)
print(json.dumps(record))
