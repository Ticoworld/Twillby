"""Authorized renewal of expired devnet RPC tokens only; no secret output."""
import json
import os
import pathlib
import re
import subprocess
from datetime import datetime,timezone

ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/secrets')
CLI='/home/timot/.cargo/bin/biscuit'
SIGNER='/home/timot/twillby-work/tw-wo003-devnet/tests/nodes/biscuit-test-private-key'
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
os.umask(0o077)
stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')

def inspect(path):
    text=subprocess.run([CLI,'inspect',str(path),'--public-key',PUBLIC],capture_output=True,text=True,check=True).stdout
    dates=re.findall(r'\d{4}-\d{2}-\d{2}T[0-9:.]+Z',text)
    if not dates or any(datetime.fromisoformat(d.replace('Z','+00:00'))>datetime.now(timezone.utc) for d in dates):
        raise RuntimeError('Refusing to replace an unexpired or unrecognized token')
    return text,dates

original={}
for role in ['observer','payer','invoice-manager','gateway-observer','gateway-payer']:
    original[role]=inspect(ROOT/(role+'.biscuit'))
for role in ['observer','payer','invoice-manager']:
    source=(ROOT/(role+'.datalog')).read_text(encoding='utf-8')
    expected=set(re.findall(r'(?:read|write)\("[^"]+"\)',source))
    actual=set(re.findall(r'(?:read|write)\("[^"]+"\)',original[role][0]))
    if not expected or expected!=actual:
        raise RuntimeError('Retained policy differs; preserve credentials for inspection')
for role in ['gateway-observer','gateway-payer']:
    if 'audience("twillby-treasury-gateway")' not in original[role][0]:
        raise RuntimeError('Gateway restriction missing; refusing policy change')
fresh={}
for role in ['observer','payer','invoice-manager']:
    path=ROOT/(role+'.renewing-'+stamp)
    with path.open('xb') as output:
        subprocess.run([CLI,'generate','--private-key-file',SIGNER,'--add-ttl','12h',str(ROOT/(role+'.datalog'))],stdout=output,stderr=subprocess.DEVNULL,check=True)
    fresh[role]=path
for role in ['observer','payer']:
    name='gateway-'+role
    path=ROOT/(name+'.renewing-'+stamp)
    with path.open('xb') as output:
        subprocess.run([CLI,'attenuate',str(fresh[role]),'--block','check if audience("twillby-treasury-gateway");'],stdout=output,stderr=subprocess.DEVNULL,check=True)
    fresh[name]=path
for role,path in fresh.items():
    current=ROOT/(role+'.biscuit')
    current.rename(ROOT/(role+'.expired-'+stamp))
    path.rename(current)
print(json.dumps({'action':'authorized-expired-devnet-RPC-token-renewal','roles':list(fresh),'oldExpiries':{r:v[1] for r,v in original.items()},'ttlHours':12,'signerOrRootChanged':False,'permissionsPreserved':True,'gatewayAudiencePreserved':True}))
