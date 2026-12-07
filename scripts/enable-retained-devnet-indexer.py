"""Enable official embedded indexer on the same retained isolated CKB state.
Stops only the verified CKB process, never Fiber/WSL or any financial database.
"""
import copy
import json
import os
import pathlib
import re
import shutil
import signal
import socket
import subprocess
import time
import tomllib
from owner_devnet_fixture import rpc,GENESIS,ROOT

BASE=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
DATA=BASE/'tests/deploy/node-data'
BINARY='/home/timot/ayrvo-wo02d-tools/extracted/ckb_v0.210.0_x86_64-unknown-linux-gnu-portable/ckb'
os.umask(0o077)
path=ROOT/'enable-retained-indexer-r1.json'
with path.open('x',encoding='utf-8') as output:
    json.dump({'stage':'preflight'},output)
record={'network':'isolated-devnet','fiberRestarted':False,'stateReset':False}
def save():
    path.write_text(json.dumps(record,indent=2)+'\n',encoding='utf-8')
if rpc(8114,'get_block_hash',['0x0'])!=GENESIS:
    raise RuntimeError('Wrong chain')
record['beforeTip']=rpc(8114,'get_tip_header')
for port in [18314,18315]:
    channels=rpc(port,'list_channels',[{'only_pending':False}])['channels']
    clean=[c for c in channels if c['channel_id']=='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e'][0]
    if clean['state']['state_name']!='ChannelReady' or any(list(t.get('status',{}).values())!=['RemoveAckConfirmed'] for t in clean.get('pending_tlcs',[])):
        raise RuntimeError('Active payment on qualified route; postpone maintenance')
    record[str(port)]={'local':clean['local_balance'],'remote':clean['remote_balance'],'retainedTlcs':clean.get('pending_tlcs',[])}
inventory=json.loads(pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/resume-absent-devnet-r1.json').read_text(encoding='utf-8'))
pid=next(p['pid'] for p in inventory['processes'] if p['service']=='ckb')
command=pathlib.Path(f'/proc/{pid}/cmdline').read_bytes().split(b'\0')
if os.fsencode(BINARY) not in command or os.fsencode(DATA) not in command or b'run' not in command:
    raise RuntimeError('Unexpected CKB process; refusing maintenance')
config=DATA/'ckb.toml'
source=config.read_text(encoding='utf-8')
original=tomllib.loads(source)
if original['rpc']['listen_address']!='127.0.0.1:8114':
    raise RuntimeError('Unexpected RPC binding')
shutil.copyfile(config,ROOT/'ckb-before-indexer.toml')
updated=copy.deepcopy(original)
updated['rpc']['modules']=list(dict.fromkeys(original['rpc']['modules']+['Indexer']))
section=re.search(r'\[rpc\](.*?)(?=\n\[|\Z)',source,re.S)
if not section:
    raise RuntimeError('RPC section unavailable')
replacement=re.sub(r'(?m)^modules\s*=\s*\[[^]]*\]', 'modules = '+json.dumps(updated['rpc']['modules']),section.group(0),count=1)
new_source=source[:section.start()]+replacement+source[section.end():]
if tomllib.loads(new_source)!=updated:
    raise RuntimeError('Unrelated configuration change rejected')
record['stage']='graceful-ckb-stop';record['previousPid']=pid;save()
os.kill(pid,signal.SIGTERM)
for _ in range(120):
    process=pathlib.Path(f'/proc/{pid}/stat')
    if not process.exists() or process.read_text().split()[2]=='Z':
        break
    time.sleep(.25)
else:
    raise RuntimeError('CKB still running; no replacement process started')
for port in [8114,8115]:
    with socket.socket() as probe:
        probe.bind(('127.0.0.1',port))
shutil.copytree(DATA/'data/db',ROOT/'chain-before-indexer-db')
config.write_text(new_source,encoding='utf-8')
record['stage']='starting-retained-chain-with-indexer';save()
with (ROOT/'ckb-indexer.log').open('xb') as log:
    process=subprocess.Popen([BINARY,'-C',str(DATA),'run','--indexer'],cwd=BASE,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
record['newPid']=process.pid;save()
for _ in range(120):
    try:
        if rpc(8114,'get_block_hash',['0x0'])==GENESIS:
            tip=rpc(8114,'get_indexer_tip')
            if tip and int(tip['block_number'],16)>=int(record['beforeTip']['number'],16):
                record['indexerTip']=tip;break
    except Exception:
        if process.poll() is not None:
            raise RuntimeError('CKB exited; preserved original data/config and private logs')
    time.sleep(.25)
else:
    raise RuntimeError('Indexer readiness not yet confirmed; inspect existing process, do not start another')
record['afterTip']=rpc(8114,'get_tip_header')
if record['beforeTip']['hash']!=record['afterTip']['hash']:
    raise RuntimeError('Unexpected chain tip change during maintenance')
record['stage']='retained-indexer-qualified';save()
print(json.dumps({'stage':record['stage'],'beforePid':pid,'afterPid':process.pid,'tipPreserved':True,'indexerTip':record['indexerTip'],'fiberRestarted':False,'databaseReset':False,'stoppedDatabaseBackup':True}))
