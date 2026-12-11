/* Account, treasury, provider and ledger panels. Logic and API contracts are unchanged from the previous frontend. */
import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import {externalWallet, externalWalletTokenKey} from '../external-wallet-client.js';
import {ownerRequest} from '../owner-wallet-browser.js';
import {Icon} from './art.js';
import {Amount, Button, money, useAction, useFetch, type Run} from './core.js';
import {BudgetBar} from './widgets.js';
import type {Summary} from './earnings.js';

/* Built-in browser-held account: opens the independent wallet origin in its own window. */
export function BrowserAccount({onChange}: {onChange: () => Promise<void> | void}) {
  const [settings, setSettings] = useState<any>(), [notice, setNotice] = useState(''), popup = useRef<Window | null>(null), busy = useRef(false), changed = useRef(onChange);
  changed.current = onChange;
  useEffect(() => { void api('/member/browser-wallet/settings').then(setSettings).catch(() => {}); }, []);
  useEffect(() => {
    if (!settings?.enabled) return; let active = true;
    const listener = async (event: MessageEvent) => {
      if (event.origin !== settings.walletOrigin || event.source !== popup.current || event.data?.domain !== 'twillby-member-wallet-v1' || typeof event.data.id !== 'string' || event.data.id.length > 64 || !['admission', 'connect', 'owner-challenge', 'owner-connect'].includes(event.data.kind) || JSON.stringify(event.data).length > 24000 || busy.current) return;
      busy.current = true; const target = popup.current;
      try {
        const value = await api('/member/browser-wallet/' + event.data.kind, 'POST', event.data.value);
        if (active) target?.postMessage({domain: 'twillby-member-wallet-v1', id: event.data.id, value}, settings.walletOrigin);
        if (event.data.kind === 'connect') { setNotice('Browser identity connected. Receiving capacity still needs independent verification.'); await changed.current(); }
      } catch { if (active) target?.postMessage({domain: 'twillby-member-wallet-v1', id: event.data.id, error: true}, settings.walletOrigin); setNotice('Account connection needs attention in the independent wallet window.'); }
      finally { busy.current = false; }
    };
    window.addEventListener('message', listener); return () => { active = false; window.removeEventListener('message', listener); };
  }, [settings]);
  if (!settings?.enabled) return null;
  return <details className="more"><summary>Built-in account</summary>
    <p className="small muted">Create or unlock an account held in this browser. Its keys and unlock phrase stay in a separate wallet window. Sponsored services keep working while it is being set up.</p>
    <Button tone="soft" small style={{marginTop: 10}} onClick={() => { popup.current = window.open(settings.walletOrigin + '/account', 'twillby-independent-member-account', 'popup,width=820,height=840'); if (!popup.current) setNotice('Allow the wallet window to open, then try again.'); }}>Open my account</Button>
    <p className="tiny faint" style={{marginTop: 10}}>Test funds only. Keep this browser profile and its channel state: a root key alone cannot recover an active channel.</p>
    {notice && <p className="notice" role="status" style={{marginTop: 10}}>{notice}</p>}
  </details>;
}

/* Owner-operated account used to pay for sessions and reviews from your own funds. */
export function OwnerAccount({run, onChange}: {run: Run; onChange: () => Promise<void> | void}) {
  const [endpoints, setEndpoints] = useState<string[]>([]), [connections, setConnections] = useState<any[]>([]), [notice, setNotice] = useState('');
  const load = async () => { const [e, c] = await Promise.all([api<string[]>('/commerce/owner-endpoints'), api<any[]>('/commerce/owner-connections')]); setEndpoints(e); setConnections(c); };
  useEffect(() => { void load().catch(() => {}); }, []);
  const [busy, act] = useAction(run);
  if (!endpoints.length) return null;
  return <details className="more"><summary>Pay for services from your own funds</summary>
    <p className="small muted">Connect an account you operate. Each service gets its own spending limit, fees included. Community sponsorship stays separate.</p>
    {connections.map(c => <div key={c.id} className="panel flat" style={{marginTop: 10}}><b>Account connected</b> <span className={'tag ' + (c.state === 'ready' ? 'mint' : 'sun')}>{c.state === 'ready' ? 'Receiving verified' : 'Verification pending'}</span>
      <p className="small muted" style={{marginTop: 6}}>{c.network === 'pudge-testnet' ? 'Pudge testnet.' : 'Isolated devnet.'} You operate its signer, recovery and withdrawal. Twillby only receives bounded service permission.</p><code>{c.fiber_public_key}</code></div>)}
    <form className="form" style={{marginTop: 12}} onSubmit={e => { e.preventDefault(); const endpoint = String(new FormData(e.currentTarget).get('endpoint')); void act(async () => {
      const account = await ownerRequest(endpoint, '/account', {});
      if (!connections.some(c => c.endpoint === endpoint && c.fiber_public_key === account.publicKey)) {
        const challenge = await api<any>('/commerce/owner-challenges', 'POST', {endpoint, destination: account.publicKey, receiptKey: account.receiptKey});
        const proof = await ownerRequest(endpoint, '/invoice', {amountShannons: '1', description: challenge.description});
        await api('/commerce/owner-connect', 'POST', {challengeId: challenge.id, invoice: proof.invoice});
      }
      setNotice('Account control verified. Pick a service and approve its limit.'); await load(); await onChange();
    }); }}>
      <label className="field">Account connection<select name="endpoint">{endpoints.map(e => <option key={e} value={e}>{new URL(e).hostname === '127.0.0.1' ? 'Local owner authority · ' + new URL(e).port : e}</option>)}</select></label>
      <label className="check"><input type="checkbox" required />I control this account, or have its operator's authorization.</label>
      <Button tone="soft" busy={busy}>{connections.length ? 'Reopen owner approval' : 'Open owner approval'}</Button>
    </form>
    {notice && <p className="notice good" role="status" style={{marginTop: 10}}>{notice}</p>}
  </details>;
}

/* External Fiber account: prove control, receive rewards, withdraw. */
export function ExternalAccount({run, summary, reload, notify}: {run: Run; summary?: Summary; reload: () => Promise<void> | void; notify: (m: string) => void}) {
  const [challenge, setChallenge] = useState<{id: string; description: string; expires_at: string} | null>(null);
  const [channels, setChannels] = useState<Array<{id: string; state: string; localShannons: string; pendingCount: number; closeTransactionHash: string | null}>>([]);
  const [receipt, setReceipt] = useState<any>(summary?.accounts.find(a => a.state === 'closed' && a.closure)?.closure ?? null);
  const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>; };
  const [busy, act] = useAction(run);
  const [linkErr, setLinkErr] = useState('');
  /** A connector that is not running surfaces as a bare "Failed to fetch"; say what it means and keep it next to the form that caused it. */
  const guard = (fn: () => Promise<void>) => { setLinkErr(''); void act(async () => { try { await fn(); } catch (e) {
    const m = (e as Error).message ?? '';
    if (/fetch|network|load failed/i.test(m)) { setLinkErr('We could not reach your Fiber account connector. Check that it is running on this computer and that the session authorization is current, then try again.'); return; }
    setLinkErr(m || 'That did not work. Check the authorization and try again.');
  } }); };
  const hasAccount = !!summary?.accounts?.some(a => a.state !== 'closed' || a.closure);
  return <>
    <details className="more" open={!hasAccount ? true : undefined}><summary>Connect an external Fiber account</summary>
      <form className="form" onSubmit={e => { const v = form(e); guard(async () => {
        sessionStorage.setItem(externalWalletTokenKey, v.authorization);
        const account = await externalWallet('/account');
        const proof = await api<any>('/member/account/challenges', 'POST', {publicKey: account.publicKey});
        const invoice = await externalWallet('/invoice', {amountShannons: '1', description: proof.description});
        await api('/member/account/connect', 'POST', {challengeId: proof.id, invoice: invoice.invoice});
        await api('/member/account/refresh', 'POST', {}); await reload(); notify('External account control and receiving liquidity verified.');
      }); }}>
        <label className="field">Session authorization<input name="authorization" type="password" autoComplete="off" required /><small>Local devnet connector. It stays in this tab and the connector, and permits one approved 1 CKB purchase with zero routing fee.</small></label>
        <Button tone="primary" busy={busy}>Connect local account</Button>
        {linkErr && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{linkErr}</span></p>}
      </form>
      <Button tone="line" small style={{marginTop: 10}} onClick={() => guard(async () => { await externalWallet('/account'); await api('/member/account/refresh', 'POST', {}); await reload(); notify('Existing external session restored.'); })}>Check existing session</Button>
      <p className="small muted" style={{marginTop: 10}}>You control this account through your own Fiber wallet or node. Its operator controls signing, backup and withdrawal; Twillby never receives its private keys.</p>
      <details style={{marginTop: 8}}><summary className="link small" style={{cursor: 'pointer'}}>Connect another wallet manually</summary>
        <form className="form" style={{marginTop: 10}} onSubmit={e => { const v = form(e); void act(async () => setChallenge(await api('/member/account/challenges', 'POST', {publicKey: v.publicKey}))); }}>
          <label className="field">External Fiber public key<input name="publicKey" pattern="(02|03)[0-9a-fA-F]{64}" required /></label><Button tone="soft" small>Create control challenge</Button></form>
        {challenge && <form className="form" style={{marginTop: 12}} onSubmit={e => { const v = form(e); void act(async () => { await api('/member/account/connect', 'POST', {challengeId: challenge.id, invoice: v.invoice}); setChallenge(null); await reload(); notify('Account control verified. Receiving readiness still needs independent verification.'); }); }}>
          <p className="small">In your external account, create a signed 1-shannon invoice with this exact description. <b>Do not pay it.</b> Expires {new Date(challenge.expires_at).toLocaleTimeString()}.</p><code style={{display: 'block', whiteSpace: 'pre-wrap'}}>{challenge.description}</code>
          <label className="field">Signed proof invoice<textarea name="invoice" required maxLength={10000} /></label><Button tone="soft" small>Verify control</Button></form>}
      </details>
    </details>
    {hasAccount && <details className="more"><summary>Recover channel funds</summary>
      <p className="small muted">Cooperative closure returns channel funds to your own CKB funding key. Finish pending payments first; the account operator stays responsible for backup and recovery.</p>
      <form className="form" style={{marginTop: 10}} onSubmit={e => {const v=form(e); guard(async () => {
        if(v.authorization)sessionStorage.setItem(externalWalletTokenKey,v.authorization);
        setChannels((await externalWallet('/channels')).channels);
      });}}>
        <label className="field">Owner connector authorization<input name="authorization" type="password" autoComplete="off" /></label>
        <Button tone="soft" small>Review closure</Button>
      </form>
      {channels.map(c => <div key={c.id} className="panel flat" style={{marginTop: 10}}><b>{c.state}</b><p className="small muted">{money(c.localShannons)} in channel · {c.pendingCount} unresolved payments</p>
        {c.state === 'ChannelReady' && <Button tone="danger" small disabled={c.pendingCount > 0} onClick={() => void act(async () => { await externalWallet('/close', {channelId: c.id, confirm: true}); setChannels((await externalWallet('/channels')).channels); })}>Close to my CKB key</Button>}
        {c.closeTransactionHash && <><details><summary className="small">Close transaction</summary><code>{c.closeTransactionHash}</code></details>
         <Button tone="line" small onClick={() => guard(async () => {
          const result=await api('/member/account/verify-channel-closure','POST',{channelId:c.id});
          setReceipt(result);await reload();notify('Channel recovery verified on CKB.');
         })}>Verify this channel recovery</Button></>}</div>)}
      {channels.length > 0 && <Button tone="line" small style={{marginTop: 10}} onClick={() => void act(async () => { const r = await api<any>('/member/account/confirm-closure', 'POST', {}); setReceipt(r); await reload(); setChannels((await externalWallet('/channels')).channels); notify('Closure and returned outputs independently verified on CKB.'); })}>Verify returned funds on CKB</Button>}
      {receipt && <p className="notice good" style={{marginTop: 10}}><Icon name="check" size={20} />{money(receipt.returnedShannons)} returned in independently verified CKB outputs.</p>}
    </details>}
  </>;
}

/* Treasury enrollment + funded programme creation (organizer). */
export function TreasuryPanel({communityId, run, refresh, compact}: {communityId: string; run: Run; refresh: () => Promise<void>; compact?: boolean}) {
  const t = useFetch(() => api<any[]>('/communities/' + communityId + '/treasuries'), [communityId]);
  const treasuries = t.value ?? [];
  const eligible = useFetch(() => api<{id: string; custodyDescription: string}[]>('/communities/' + communityId + '/treasury-routes'), [communityId]);
  const routes = eligible.value ?? [];
  const [busy, act] = useAction(run);
  const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
  return <div className="col">
    <details className="more" open={compact ? undefined : !treasuries.length && !t.loading}><summary>{treasuries.length ? 'Treasury connected' : compact ? 'I have a route ID and code' : 'Connect a funding treasury'}</summary>
      <p className="small muted">On Pudge testnet, campaign funds come from a treasury account the Twillby operator verifies and admits. The operator gives you a <b>route ID</b> and a one-time <b>enrollment code</b>. Paste them here once and the campaign can draw on that treasury. Funds stay under the disclosed operator&apos;s control, and your customers never touch them.</p>
      <form className="form" style={{marginTop: 10}} onSubmit={e => { const d = form(e); void act(async () => { await api('/communities/' + communityId + '/treasury-enrollments', 'POST', d); await t.reload(); }); }}>
        {routes.length ? <label className="field">Available treasury<select name="routeId">{routes.map(route => <option key={route.id} value={route.id}>{route.custodyDescription}</option>)}</select></label> :
        <label className="field">Route ID from the operator<input name="routeId" required /></label>}<label className="field">One-time enrollment code<input name="code" type="password" autoComplete="off" required /></label><Button tone="soft" busy={busy}>Enroll treasury</Button></form>
      {treasuries.map(x => <details key={x.treasury_id} style={{marginTop: 10}}><summary className="small">Custody details</summary><p className="small muted">{x.custody_description}</p><code>{x.node_public_key}</code></details>)}
    </details>
    {treasuries.length > 0 && <details className="more"><summary>New funded programme</summary>
      <form className="form" onSubmit={e => { const d = form(e); void act(async () => { await api('/communities/' + communityId + '/programmes', 'POST', {...d, allocation: ckbToShannons(d.allocation)}); await refresh(); }); }}>
        <label className="field">Treasury<select name="treasuryId">{treasuries.map(x => <option key={x.treasury_id} value={x.treasury_id}>{x.custody_description}</option>)}</select></label>
        <label className="field">Programme name<input name="name" required /></label>
        <label className="field">Allocation (CKB)<input name="allocation" inputMode="decimal" required /><small>A spending limit. Every reservation also checks the account's real capacity.</small></label>
        <Button tone="primary" busy={busy}>Create programme draft</Button></form></details>}
  </div>;
}

/* Provider enrollment. */
export function ProviderEnroll({run, refresh, open, label = 'Enroll as a provider'}: {run: Run; refresh: () => Promise<void>; open?: boolean; label?: string}) {
  const f = useFetch(async () => { const [t, a] = await Promise.all([api<any[]>('/commerce/provider-transports'), api<any[]>('/commerce/provider-accounts')]); return {t, a}; }, []);
  const [busy, act] = useAction(run);
  const t = f.value?.t ?? [], a = f.value?.a ?? [];
  return <details className="more" open={open}><summary>{label}</summary>
    {!a.length ? <p className="notice" style={{marginTop: 10}}>You need a verified receiving account first. <a href="/app/wallet?for=payout">Verify one in Funds</a>, then come back here.</p> :
      <form className="form" style={{marginTop: 10}} onSubmit={e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)); void act(async () => { await api('/commerce/provider-enrollments', 'POST', d); await refresh(); await f.reload(); }); }}>
        <label className="field">Provider name<input name="name" maxLength={120} required /></label>
        <label className="field">Approved service transport<select name="transportId">{t.map(x => <option key={x.id} value={x.id}>{x.id} · {x.destination}</option>)}</select></label>
        <label className="field">Your verified receiving account<select name="accountId">{a.map(x => <option key={x.id} value={x.id}>{x.network} · {x.fiber_public_key}</option>)}</select></label>
        <Button tone="primary" busy={busy}>Verify and enroll</Button></form>}
  </details>;
}

/* Live programme allocation: exact ledger values; only the drawing uses bounded proportions. */
export function Budget({id}: {id: string}) {
  const b = useFetch(() => api<any>('/commerce/programmes/' + id + '/budget'), [id], 3000);
  if (!b.value) return b.loading ? <div className="skel" style={{height: 150}} /> : null;
  const v = b.value;
  const allocation = BigInt(v.allocation);
  return <div className="panel" aria-label="Campaign budget">
    <div className="row between wrap"><div className="row" style={{alignItems: 'baseline', gap: 8}}><Amount value={v.allocation} className="" /><span className="muted">campaign budget</span></div>
      <span className="tag faint" role="status">{b.error ? 'Update delayed' : 'Updated ' + new Date(v.observedAt).toLocaleTimeString()}</span></div>
    <div style={{marginTop: 14}}><BudgetBar allocation={allocation} spent={BigInt(v.spent)} held={BigInt(v.reserved)} tasks={BigInt(v.task_reserved)} /></div>
    {v.uncommitted_allocation != null && (() => {
      const promised = BigInt(v.unreserved_permissions ?? '0'), uncommitted = BigInt(v.uncommitted_allocation), free = uncommitted > promised ? uncommitted - promised : 0n;
      if (v.unreserved_permissions == null) return null;
      const rows: [string, string, string][] = [['Promised to customers', v.unreserved_permissions, 'Allowances not spent yet'], ['Open for new customers', String(free), 'Safe to put into new invitations']];
      return <dl className="breakdown" style={{marginTop: 14}}>{rows.map(([k, val, hint]) => <div key={k}><dt>{k}{hint && <small>{hint}</small>}</dt><dd className="num">{money(val)}</dd></div>)}</dl>;
    })()}
    {v.funded_liquidity != null && v.uncommitted_allocation != null && BigInt(v.funded_liquidity) < BigInt(v.uncommitted_allocation) && <p className="notice" role="status" style={{marginTop: 12}}>Your funding account can cover {money(v.funded_liquidity)} right now, less than the budget left. Add funds before inviting more customers.</p>}
    {v.outstanding_reward_shannons != null && BigInt(v.outstanding_reward_shannons) > 0n && <p className="notice" style={{marginTop: 12}}><b>{money(v.outstanding_reward_shannons)}</b> in approved rewards not yet paid out.</p>}
    <p className="tiny faint" style={{marginTop: 12}}>The budget is your spending limit. Each payment also checks that your funding account can cover it. Customers who pay from their own account do not use it.</p>
    {!!v.recent?.length && <details className="more" style={{marginTop: 12}}><summary>Recent payments</summary>{v.recent.map((r: any) => <div className="item" key={r.id}><span className="grow">{r.label}<br /><small>{new Date(r.at).toLocaleString()}</small></span><b className="num">{money(r.amount)}</b></div>)}</details>}
  </div>;
}
