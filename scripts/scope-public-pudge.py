"""Issue new narrowly scoped tokens only; no native mutation or retained token replacement."""
import json, os, pathlib, subprocess
from datetime import datetime, timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo005b-pudge')
CLI='/home/timot/.cargo/bin/biscuit'
SIGNER='/home/timot/twillby-work/tw-wo003-devnet/tests/nodes/biscuit-test-private-key'
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
POLICIES={'observer':'read("node"); read("channels"); read("payments"); read("invoices"); read("graph");',
 'payer':'write("payments");','invoice-manager':'read("node"); read("invoices"); write("invoices");',
 'channel-operator':'read("node"); read("channels"); read("peers"); write("channels"); write("peers");'}
def main():
 os.umask(0o077)
 prepared=json.loads((ROOT/'prepare-r1.json').read_text());assert prepared['network']=='pudge-testnet'
 for role in POLICIES:
  if (ROOT/'secrets'/(role+'.biscuit')).exists() or (ROOT/'secrets'/(role+'.datalog')).exists():raise RuntimeError('Existing scopes must be inspected, never replaced')
 record={'network':'pudge-testnet','issuedAt':datetime.now(timezone.utc).isoformat(),'ttlHours':12,'rootChanged':False,'existingCredentialsChanged':False,'roles':[]}
 with (ROOT/'scopes-r1.json').open('x') as file:json.dump(record,file)
 for role,policy in POLICIES.items():
  source=ROOT/'secrets'/(role+'.datalog');source.write_text(policy+'\n')
  target=ROOT/'secrets'/(role+'.biscuit')
  with target.open('xb') as output:subprocess.run([CLI,'generate','--private-key-file',SIGNER,'--add-ttl','12h',str(source)],stdout=output,stderr=subprocess.DEVNULL,check=True)
  inspected=subprocess.run([CLI,'inspect',str(target),'--public-key',PUBLIC],capture_output=True,text=True,check=True).stdout
  assert all(part.strip() in inspected for part in policy.split(';') if part.strip())
  record['roles'].append({'name':role,'policy':policy})
 (ROOT/'scopes-r1.json').write_text(json.dumps(record,indent=2))
 print(json.dumps(record))
if __name__=='__main__':main()
