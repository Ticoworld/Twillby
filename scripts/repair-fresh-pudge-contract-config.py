"""Targeted correction of unfunded-channel fresh nodes; no provisioning or key replacement."""
import hashlib, json, os, pathlib, runpy, signal, subprocess, time, urllib.request
BASE=pathlib.Path('/mnt/c/Users/timot/Desktop/2026/CKB/Twillby/scripts')
prep=runpy.run_path(str(BASE/'prepare-public-pudge-nodes.py'));ROOT,BINARY=prep['ROOT'],prep['BINARY']
rpc=runpy.run_path(str(BASE/'public-pudge-channels.py'))['call']
def main():
 os.umask(0o077);ready=json.loads((ROOT/'readiness-r1.json').read_text());prepared=json.loads((ROOT/'prepare-r1.json').read_text());receipt=ROOT/'contract-config-correction-r1.json'
 assert hashlib.sha256(BINARY.read_bytes()).hexdigest()==prep['SHA256']
 record={'network':'pudge-testnet','state':'preflight','source':'official v0.11.0-rc2 config/testnet/config.yml','nodes':[],'retainedRuntimesChanged':False,'keysChanged':False}
 for node in prepared['nodes']:
  name=node['name'];path=ROOT/name;info=rpc(node['rpc'],'node_info');assert info['chain_hash']==prep['GENESIS'] and info['pubkey']==next(n['info']['pubkey'] for n in ready['nodes'] if n['name']==name)
  assert rpc(node['rpc'],'list_channels',[{'include_closed':True}])['channels']==[]
  cmd=pathlib.Path('/proc/'+str(node['pid'])+'/cmdline').read_bytes().split(b'\0');assert str(BINARY).encode() in cmd and str(path).encode() in cmd
  keys={str(k.relative_to(path)):hashlib.sha256(k.read_bytes()).hexdigest() for k in path.rglob('*') if k.is_file() and (k.name in ['key','unlock','secret_key'] or 'secret_key' in k.name)}
  assert 'ckb/key' in keys and keys
  text=(path/'config.yml').read_text();assert 'scripts:' not in text
  record['nodes'].append({'name':name,'oldPid':node['pid'],'keysBefore':keys,'oldConfigSHA256':hashlib.sha256(text.encode()).hexdigest()})
 with receipt.open('x') as f:json.dump(record,f,indent=2)
 for node in record['nodes']:
  path=ROOT/node['name'];original=(path/'config.yml').read_text()
  with (path/'config-before-contracts-r1.yml').open('x') as f:f.write(original)
  os.kill(node['oldPid'],signal.SIGTERM)
  for _ in range(100):
   if not pathlib.Path('/proc/'+str(node['oldPid'])).exists():break
   time.sleep(.1)
  else:raise RuntimeError('Fresh node did not gracefully stop; no forced termination')
  text=original.replace('\nrpc:', '\n'+prep['official_scripts']()+'\nrpc:',1);(path/'config.yml').write_text(text)
  with (path/'native-contract-config-r2.log').open('x') as log:
   process=subprocess.Popen([str(BINARY),'-d',str(path),'-c',str(path/'config.yml')],env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':(path/'unlock').read_text()},stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
  node['newPid']=process.pid
  for relative,digest in node['keysBefore'].items():assert hashlib.sha256((path/relative).read_bytes()).hexdigest()==digest
  receipt.write_text(json.dumps(record,indent=2))
 record['state']='fresh-config-corrected-readiness-pending';receipt.write_text(json.dumps(record,indent=2));print(json.dumps(record))
if __name__=='__main__':main()
