"""Resume only verified-absent retained 005A dependencies after runtime disappearance."""
import pathlib,subprocess,socket,os,json,re,time
root=pathlib.Path('/home/timot/twillby-work');base=root/'tw-wo003-devnet';logs=root/'tw-wo005a';logs.mkdir(exist_ok=True,mode=0o700)
receipt=logs/'resume-absent-runtime-r1.json'
with receipt.open('x') as f:f.write('{"state":"preflight"}')
for port in [55433,8114,18314,18315,18316,18415,18418]:
 with socket.socket() as s:
  s.settimeout(.3)
  if s.connect_ex(('127.0.0.1',port))==0:raise RuntimeError('Existing listener preserved')
record={'state':'starting-absent-current-state','processes':[],'databaseReset':False,'signerRestored':False,'paymentsReplayed':False}
def save():receipt.write_text(json.dumps(record))
def start(name,args,cwd,env=None):
 with (logs/(name+'-resume-r1.log')).open('x') as log:
  p=subprocess.Popen(args,cwd=cwd,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
 record['processes'].append({'service':name,'pid':p.pid});save();return p
pg='/home/timot/.local/opt/twillby-postgres16-16.15-20261206'
env={**os.environ,'LD_LIBRARY_PATH':pg+'/deps/usr/lib/x86_64-linux-gnu'}
r=subprocess.run([pg+'/usr/lib/postgresql/16/bin/pg_ctl','-D','/home/timot/.local/share/twillby/pg-test-20261206/data','-l',str(logs/'postgres-resume-r1.log'),'-w','start'],env=env,capture_output=True,timeout=60)
if r.returncode:raise RuntimeError('Retained PostgreSQL startup failed; inspect private log')
start('ckb',['/home/timot/ayrvo-wo02d-tools/extracted/ckb_v0.210.0_x86_64-unknown-linux-gnu-portable/ckb','-C',str(base/'tests/deploy/node-data'),'run','--indexer'],str(base))
for _ in range(60):
 try:
  with socket.create_connection(('127.0.0.1',8114),timeout=.3):break
 except OSError:time.sleep(.3)
fixture=(base/'tests/nodes/start.sh').read_text()
nodes=[]
for n in [1,2,3]:
 directory=base/('tests/nodes/'+str(n));password=(base/'secrets/node1-password').read_text().strip() if n==1 else re.search(r"FIBER_SECRET_KEY_PASSWORD='([^']+)' LOG_PREFIX=\$'\[node "+str(n)+r"\]'",fixture).group(1)
 nodes.append(('node-'+str(n),directory,password))
for name,directory in [('provider-b',root/'tw-wo004-economy/nodes/provider-b'),('owner',root/'tw-wo004-owner/node')]:nodes.append((name,directory,(directory/'unlock').read_text().strip()))
for name,directory,password in nodes:
 if not (directory/'ckb/key').exists():raise RuntimeError('Current signer state missing')
 start(name,[str(root/'fiber-git-http1/target/debug/fnn'),'-d',str(directory),'-c',str(directory/'config.yml')],str(base),{**os.environ,'FIBER_SECRET_KEY_PASSWORD':password})
record['state']='processes-started-readiness-pending';save();print(json.dumps(record))
