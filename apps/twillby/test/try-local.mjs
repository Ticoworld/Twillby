// One command for hands-on testing: starts the isolated local stack (real server, real database, simulated payment
// network), seeds a campaign, and prints accounts and links. Run: npm run try. Stop with Ctrl+C.
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const info = join(tmpdir(), 'twillby-try-info.json');
const sh = (c, a, o = {}) => spawnSync(c, a, {encoding: 'utf8', ...o});
const say = m => console.log(m);

// 1. Database (WSL PostgreSQL cluster used for local qualification).
const pg = '/home/timot/.local/opt/twillby-postgres16-16.15-20261206/usr/lib/postgresql/16/bin';
say('Starting the local database...');
sh('wsl.exe', ['-e', 'bash', '-lc', `mkdir -p /tmp/uiqual; cd ~/.local/share/twillby-ui-qual && (${pg}/pg_ctl -D data status >/dev/null 2>&1 || ${pg}/pg_ctl -D data -l pg.log -w start >/dev/null 2>&1)`]);

// Bring the schema up to date after pulling new backend work, and let the application role use any new tables.
const admin = {...process.env, PGHOST: '127.0.0.1', PGPORT: '55440', PGUSER: 'uiqual', PGPASSWORD: 'uiqual-local-only', PGDATABASE: 'twillby_activation_test', TWILLBY_TEST_DATABASE: '1'};
sh(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsx', 'src/migrate-test-database.ts'], {env: admin, shell: true});
{
  const {default: pgm} = await import('pg');
  const c = new pgm.Client({host: '127.0.0.1', port: 55440, user: 'uiqual', password: 'uiqual-local-only', database: 'twillby_activation_test'});
  await c.connect();
  await c.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO twillby_app');
  await c.query('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO twillby_app');
  await c.end();
}

// 2. Free the ports from any earlier run.
for (const port of [18961, 19998]) sh('powershell.exe', ['-NoProfile', '-Command', `(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue).OwningProcess | ForEach-Object { Stop-Process -Id $_ -Force }`]);
if (existsSync(info)) rmSync(info);

// 3. Server.
const env = {...process.env, PGHOST: '127.0.0.1', PGPORT: '55440', PGUSER: 'twillby_app', PGPASSWORD: 'uiqual-app-local', PGDATABASE: 'twillby_activation_test',
  TWILLBY_TEST_DATABASE: '1', TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT: '1', NODE_ENV: 'test', REAL_API_INFO: info};
const child = spawn(process.execPath, ['test/real-api-local.mjs'], {env, stdio: ['ignore', 'ignore', 'inherit']});
process.on('SIGINT', () => { child.kill(); process.exit(0); });
for (let i = 0; i < 40 && !existsSync(info); i++) await new Promise(r => setTimeout(r, 1000));
if (!existsSync(info)) { say('The local server did not start. Check that the database is running.'); child.kill(); process.exit(1); }
const s = JSON.parse(readFileSync(info, 'utf8'));

// Friendly addresses instead of generated ids (earlier runs' addresses are renamed out of the way).
const {default: pgm} = await import('pg');
const db = new pgm.Client({host: '127.0.0.1', port: 55440, user: 'uiqual', password: 'uiqual-local-only', database: 'twillby_activation_test'});
await db.connect();
for (const [old, name] of [[s.sponsorEmail, 'founder'], [s.providerEmail, 'expert'], [s.customerEmail, 'customer']]) {
  await db.query(`UPDATE users SET email=id||'@previous-run.invalid' WHERE email=$1`, [name + '@twillby.test']);
  await db.query('UPDATE users SET email=$1 WHERE email=$2', [name + '@twillby.test', old]);
}
// Believable names for the sample sponsor, experts and services. Amounts stay tiny: the simulated treasury only holds 0.00001 CKB.
// Published offers are immutable through the app, so the seed edits bypass triggers for this local-only session.
await db.query('SET session_replication_role = replica').catch(() => {});
const rename = (sql, args) => db.query(sql, args).catch(() => {});
await rename(`UPDATE communities SET name='Northwind API' WHERE name='Commerce fixture'`);
await rename(`UPDATE programmes SET name='Developer onboarding' WHERE name='Commercial programme'`);
await rename(`UPDATE users SET display_name='Maya Okafor' WHERE email='founder@twillby.test'`);
await rename(`UPDATE users SET display_name='Daniel Reyes' WHERE email='expert@twillby.test'`);
await rename(`UPDATE users SET display_name='Priya Nair' WHERE email='customer@twillby.test'`);
await rename(`UPDATE providers SET name='Daniel Reyes' WHERE name='Independent fixture provider'`);
await rename(`UPDATE commerce_offers SET title='Live integration help', brief='Screen-share with an integration engineer and get your first request working.' WHERE title='Integration help'`);
await rename(`UPDATE commerce_offers SET title='Setup review', brief='A written review of your configuration with the exact changes to make.' WHERE title='Configuration review'`);
await rename(`UPDATE commerce_offers SET title='Webhook recovery guide', brief='Step-by-step guide to recover from failed webhook deliveries.' WHERE title='Practical working session'`);
await rename(`UPDATE commerce_offers SET review_seconds=300`);
await db.end();
s.sponsorEmail = 'founder@twillby.test'; s.providerEmail = 'expert@twillby.test'; s.customerEmail = 'customer@twillby.test';

// 4. Seed: sponsor signs in, sets the goal and makes a customer invitation.
const call = async (path, body, cookie) => {
  const r = await fetch(s.origin + '/api' + path, {method: 'POST', headers: {'Content-Type': 'application/json', Origin: s.origin, ...(cookie ? {Cookie: cookie} : {})}, body: JSON.stringify(body)});
  return {r, j: await r.json().catch(() => ({}))};
};
const login = await call('/auth/sign-in/email', {email: s.sponsorEmail, password: s.password});
const cookie = login.r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
const root = '/commerce/programmes/' + s.programme + '/activation';
await call(root + '/milestone', {definition: 'A successful first request in production'}, cookie);
const iso = d => new Date(Date.now() + d * 86400000 - 300000).toISOString();
const bud = await (await fetch(s.origin + '/api/commerce/programmes/' + s.programme + '/budget', {headers: {Cookie: cookie}})).json();
const limit = String(BigInt(bud.uncommitted_allocation ?? bud.allocated) / 2n || 1n);
const inv = await call(root + '/invitations', {spendingLimit: limit, expiresAt: iso(3), allowanceExpiresAt: iso(14), offers: Object.values(s.offers).map(offerId => ({offerId}))}, cookie);
const link = inv.j.token ? `${s.origin}/app/join/${inv.j.token}` : null;

say(`
Twillby is running at ${s.origin}   (test funds, simulated payment network)

Sign in with these accounts. The password for all of them is  ${s.password}

  Founder / sponsor   ${s.sponsorEmail}
                      open ${s.origin}/app/organizer
  Expert              ${s.providerEmail}
                      open ${s.origin}/app/provider
  Customer            ${s.customerEmail}
                      open ${s.origin}/app

${link ? `Customer invitation (open in a private window, or sign up as a new customer):\n  ${link}` : 'The invitation could not be created: ' + JSON.stringify(inv.j)}

Suggested run:
  1. As the customer, open the invitation, create an account, describe a problem and pick the sponsored session or review.
  2. As the expert, open the case on the Expert desk and deliver or run the session.
  3. As the founder, open Outcomes to see spend, the customer's report and the goal.
Press Ctrl+C here to stop. Each run starts from a fresh fixture.
`);
await new Promise(() => {});
