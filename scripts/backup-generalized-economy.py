"""Exclusive backups before TW-WO-005A additive deployment; no native mutation."""
import json,os,pathlib,subprocess,sys,hashlib
request=json.load(sys.stdin)
environment=os.environ.copy();environment['PGPASSWORD']=request['password']
environment['LD_LIBRARY_PATH']='/home/timot/.local/opt/twillby-postgres16-16.15-20261206/deps/usr/lib/x86_64-linux-gnu'
binary='/home/timot/.local/opt/twillby-postgres16-client-16.15-20261206/usr/lib/postgresql/16/bin/'
results=[]
for database in ['twillby_economy_test','twillby_owner_authority_test','twillby_commerce_provider_test','twillby_treasury_authority_test']:
 archive=pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/backups')/(database+'-before-005a-r1.dump')
 with archive.open('xb') as target:
  os.chmod(archive,0o600)
  subprocess.run([binary+'pg_dump','-h','127.0.0.1','-p','55433','-U','twillby_test_admin','-d',database,'--format=custom'],env=environment,stdout=target,stderr=subprocess.DEVNULL,check=True)
 listing=subprocess.run([binary+'pg_restore','--list',str(archive)],env=environment,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True)
 results.append({'database':database,'bytes':archive.stat().st_size,'readable':bool(listing.stdout),'sha256':hashlib.sha256(archive.read_bytes()).hexdigest()})
print(json.dumps(results))
