"""Protected local devnet backup; credentials enter on stdin, never argv/logs."""
import json
import os
import pathlib
import subprocess
import sys

root = pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/backups')
root.mkdir(mode=0o700, exist_ok=True)
archive = root / 'economy-before-authority-20261206-r2.dump'
environment = os.environ.copy()
environment['PGPASSWORD'] = json.load(sys.stdin)['password']
runtime = '/home/timot/.local/opt/twillby-postgres16-16.15-20261206'
environment['LD_LIBRARY_PATH'] = runtime + '/deps/usr/lib/x86_64-linux-gnu'
binary = '/home/timot/.local/opt/twillby-postgres16-client-16.15-20261206/usr/lib/postgresql/16/bin/'
with archive.open('xb') as target:
    os.chmod(archive, 0o600)
    subprocess.run([binary + 'pg_dump', '-h', '127.0.0.1', '-p', '55433', '-U',
                    'twillby_test_admin', '-d', 'twillby_economy_test', '--format=custom'],
                   env=environment, stdout=target, stderr=subprocess.DEVNULL, check=True)
result = subprocess.run([binary + 'pg_restore', '--list', str(archive)], env=environment,
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True)
print(json.dumps({'database': 'twillby_economy_test', 'backupBytes': archive.stat().st_size,
                  'archiveReadable': bool(result.stdout), 'existingDatabaseRecreated': False}))
