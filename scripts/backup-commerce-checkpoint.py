"""One-shot product and independent provider backups before terms hardening."""
import json
import os
import pathlib
import subprocess
import sys

environment = os.environ.copy()
environment['PGPASSWORD'] = json.load(sys.stdin)['password']
environment['LD_LIBRARY_PATH'] = '/home/timot/.local/opt/twillby-postgres16-16.15-20261206/deps/usr/lib/x86_64-linux-gnu'
binary = '/home/timot/.local/opt/twillby-postgres16-client-16.15-20261206/usr/lib/postgresql/16/bin/'
results = []
for database in ['twillby_economy_test', 'twillby_commerce_provider_test']:
    archive = pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/backups') / (database+'-before-terms-hardening-r1.dump')
    with archive.open('xb') as target:
        os.chmod(archive, 0o600)
        subprocess.run([binary+'pg_dump', '-h', '127.0.0.1', '-p', '55433', '-U', 'twillby_test_admin', '-d', database, '--format=custom'], env=environment, stdout=target, stderr=subprocess.DEVNULL, check=True)
    listing = subprocess.run([binary+'pg_restore', '--list', str(archive)], env=environment, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True)
    results.append({'database':database,'bytes':archive.stat().st_size,'readable':bool(listing.stdout)})
print(json.dumps(results))
