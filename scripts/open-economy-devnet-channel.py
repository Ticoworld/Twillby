#!/usr/bin/env python3
"""Claim one fresh private devnet channel opening; never replay an open RPC."""
import argparse,json,os,pathlib,time,urllib.request
BASE=pathlib.Path('/home/timot/twillby-work/tw-wo004-economy')
CHAIN='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
def rpc(port,method,params):
    q=urllib.request.Request(f'http://127.0.0.1:{port}',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'})
    with urllib.request.urlopen(q,timeout=10) as r:body=json.load(r)
    if body.get('error'):raise RuntimeError(f'{method} rejected: '+str(body['error'].get('code')))
    return body['result']
def main():
    p=argparse.ArgumentParser();p.add_argument('--route',choices=['treasury-member','member-provider-b'],required=True);p.add_argument('--execute-isolated-devnet-opening',action='store_true');args=p.parse_args()
    if not args.execute_isolated_devnet_opening:p.error('explicit isolated devnet channel flag required')
    sender,receiver=(18314,18414) if args.route=='treasury-member' else (18414,18415)
    left,right=rpc(sender,'node_info',[]),rpc(receiver,'node_info',[])
    if left['chain_hash']!=CHAIN or right['chain_hash']!=CHAIN or left['pubkey']==right['pubkey']:raise RuntimeError('wrong devnet identities')
    channels=rpc(sender,'list_channels',[{'include_closed':True}])['channels']
    if any(c['pubkey']==right['pubkey'] for c in channels):raise RuntimeError('existing peer channel must be inspected, not recreated')
    os.umask(0o077);path=BASE/'receipts'/(args.route+'-opening.json')
    record={'network':'isolated-devnet','route':args.route,'senderKey':left['pubkey'],'receiverKey':right['pubkey'],'fundingEachShannons':'20000000000','stage':'claimed'}
    with path.open('x') as f:json.dump(record,f);f.flush();os.fsync(f.fileno())
    rpc(sender,'connect_peer',[{'address':right['addresses'][0]}])
    for _ in range(20):
        if any(peer.get('pubkey')==right['pubkey'] for peer in rpc(sender,'list_peers',[])['peers']):break
        time.sleep(.25)
    record['stage']='opening-dispatch-claimed'
    with path.open('w') as f:json.dump(record,f);f.flush();os.fsync(f.fileno())
    try:
        result=rpc(sender,'open_channel',[{'pubkey':right['pubkey'],'funding_amount':hex(20000000000),'public':False}])
        record.update({'stage':'opening-acknowledged','result':result})
    except Exception as error:
        record.update({'stage':'ambiguous','errorType':type(error).__name__})
    with path.open('w') as f:json.dump(record,f,indent=2);f.flush();os.fsync(f.fileno())
    print(json.dumps(record))
if __name__=='__main__':main()
