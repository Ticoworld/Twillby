"""Resume the recorded stopped CKB maintenance after harmless TIME_WAIT bind check."""
import json,os,pathlib,re,shutil,socket,subprocess,time,tomllib
from owner_devnet_fixture import rpc,ROOT,GENESIS
os.umask(0o077)
path=ROOT/'enable-retained-indexer-r1.json'
record=json.loads(path.read_text(encoding='utf-8'))
if record['stage']!='graceful-ckb-stop' or record.get('newPid'):
    raise RuntimeError('Unexpected maintenance phase; preserve running services')
proc=pathlib.Path('/proc')/str(record['previousPid'])/'stat'
if proc.exists() and proc.read_text().split()[2]!='Z':
    raise RuntimeError('Original CKB still exists')
for port in [8114,8115]:
    with socket.socket() as probe:
        probe.settimeout(.2)
        if probe.connect_ex(('127.0.0.1',port))==0:
            raise RuntimeError('Existing listener preserved')
base=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
data=base/'tests/deploy/node-data'
config=data/'ckb.toml'
source=(ROOT/'ckb-before-indexer.toml').read_text(encoding='utf-8')
if config.read_text(encoding='utf-8')!=source:
    raise RuntimeError('Unexpected configuration change')
original=tomllib.loads(source)
modules=list(dict.fromkeys(original['rpc']['modules']+['Indexer']))
section=re.search(r'\[rpc\](.*?)(?=\n\[|\Z)',source,re.S)
replacement=re.sub(r'(?m)^modules\s*=\s*\[[^]]*\]','modules = '+json.dumps(modules),section.group(0),count=1)
updated=source[:section.start()]+replacement+source[section.end():]
expected=tomllib.loads(source);expected['rpc']['modules']=modules
if tomllib.loads(updated)!=expected:
    raise RuntimeError('Unrelated config modification rejected')
shutil.copytree(data/'data/db',ROOT/'chain-before-indexer-db')
config.write_text(updated,encoding='utf-8')
binary='/home/timot/ayrvo-wo02d-tools/extracted/ckb_v0.210.0_x86_64-unknown-linux-gnu-portable/ckb'
with (ROOT/'ckb-indexer.log').open('xb') as log:
    process=subprocess.Popen([binary,'-C',str(data),'run','--indexer'],cwd=base,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
record.update({'newPid':process.pid,'stage':'starting-retained-chain-with-indexer','timeWaitCheckCorrected':True})
path.write_text(json.dumps(record,indent=2)+'\n',encoding='utf-8')
for _ in range(120):
    try:
        if rpc(8114,'get_block_hash',['0x0'])==GENESIS:
            tip=rpc(8114,'get_indexer_tip')
            if tip and int(tip['block_number'],16)>=int(record['beforeTip']['number'],16):
                record['indexerTip']=tip;break
    except Exception:
        if process.poll() is not None:
            raise RuntimeError('Existing process exited; inspect private log')
    time.sleep(.25)
else:
    raise RuntimeError('Readiness pending; do not create another process')
record['afterTip']=rpc(8114,'get_tip_header')
if record['beforeTip']['hash']!=record['afterTip']['hash']:
    raise RuntimeError('Unexpected tip change')
record['stage']='retained-indexer-qualified'
path.write_text(json.dumps(record,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'stage':record['stage'],'newPid':process.pid,'tipPreserved':True,'indexerTip':record['indexerTip'],'fiberRestarted':False,'databaseReset':False,'stoppedDatabaseBackup':True}))
