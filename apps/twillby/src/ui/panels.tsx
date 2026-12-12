/* Account, treasury, provider and ledger panels. Logic and API contracts are unchanged from the previous frontend. */
import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {CKB, formatUnits, parseUnits} from '../asset.js';
import {AssetNote, useAssetMoney, useAssets, useTreasuryAssetId} from './assets.js';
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
    {hasAccount && <Recovery act={act} busy={busy} reload={reload} notify={notify} summary={summary} guard={guard} linkErr={linkErr} />}
  </>;
}

type Chan = {id: string; state: string; localShannons: string; pendingCount: number | null; closeTransactionHash: string | null};
const CHAN_STATE: Record<string, string> = {ChannelReady: 'Open', ShuttingDown: 'Closing', Closed: 'Closed', AwaitingChannelReady: 'Opening', NegotiatingFunding: 'Opening'};

/** Closing a payment channel is not the same as being paid. Earnings are already in the account when they settle; this returns what remains
 *  in a channel to the owner's own CKB key, and ends that channel. It is reachable only for accounts that have an owner connector running. */
function Recovery({act, busy, reload, notify, summary, guard, linkErr}: {act: (fn: () => Promise<void>) => Promise<unknown>; busy: boolean; reload: () => Promise<void> | void; notify: (m: string) => void; summary?: Summary; guard: (fn: () => Promise<void>) => void; linkErr: string}) {
  const [channels, setChannels] = useState<Chan[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const closed = summary?.accounts.filter(a => a.closure) ?? [];
  const refresh = async () => setChannels((await externalWallet<{channels: Chan[]}>('/channels')).channels);
  // While a close is in flight, look again until it settles. The connector keeps one durable claim, so asking twice never closes twice.
  useEffect(() => {
    if (!channels?.some(c => c.state === 'ShuttingDown')) return;
    const t = setInterval(() => { void refresh().catch(() => {}); }, 5000);
    return () => clearInterval(t);
  }, [channels]);
  const verify = () => guard(async () => {
    const done = (channels ?? []).filter(c => c.state === 'Closed'); if (!done.length) { setNote('No channel has finished closing yet. This can take a few minutes.'); return; }
    const found: Record<string, string> = {};
    for (const c of done) { try { found[c.id] = (await api<{returnedShannons: string}>('/member/account/verify-channel-closure', 'POST', {channelId: c.id})).returnedShannons; } catch { /* not committed yet */ } }
    setReceipts(r => ({...r, ...found}));
    try { await api('/member/account/confirm-closure', 'POST', {}); await reload(); notify('Closure and returned outputs independently verified on CKB.'); } catch { /* other channels may still be open */ }
    setNote(Object.keys(found).length ? '' : 'Closing is not confirmed on CKB yet. Check again in a few minutes. Nothing is lost by waiting.');
  });
  return <details className="more"><summary>Close a payment channel and recover funds</summary>
    <div className="notice" style={{marginTop: 8}}><Icon name="shield" size={20} /><span><b>This is not how you receive earnings.</b> Earnings reach your account as work settles. Close a channel only when you are done with it or need its funds back on your own CKB key. Once closed, that channel cannot receive payments, and you need a new one to be paid again.</span></div>
    <form className="form" style={{marginTop: 10}} onSubmit={e => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('authorization') ?? '').trim(); guard(async () => { setNote(''); if (v) sessionStorage.setItem(externalWalletTokenKey, v); await refresh(); }); }}>
      <label className="field">Owner connector authorization<input name="authorization" type="password" autoComplete="off" /><small>Leave empty if you already connected this account in this tab. The authorization stays in this tab and is never sent to Twillby.</small></label>
      <div><Button tone="soft" small busy={busy}>{channels ? 'Refresh channels' : 'Review my channels'}</Button></div></form>
    {linkErr && <p className="notice warn" role="alert" style={{marginTop: 10}}><Icon name="alert" size={20} /><span>{linkErr}</span></p>}
    {channels?.length === 0 && <p className="small muted" style={{marginTop: 10}}>Your connector lists no channels that can be recovered here.</p>}
    {channels?.map(c => { const label = CHAN_STATE[c.state] ?? c.state, unresolved = c.pendingCount === null || c.pendingCount > 0;
      return <div key={c.id} className="panel flat" style={{marginTop: 10}}><div className="row wrap"><b className="grow">Channel ending {c.id.slice(-6)}</b><span className={'tag ' + (c.state === 'ChannelReady' ? 'mint' : c.state === 'Closed' ? '' : 'sun')}>{label}</span></div>
        <p className="small muted" style={{margin: '6px 0 0'}}>{money(c.localShannons)} on your side{c.pendingCount ? ' · ' + c.pendingCount + ' unresolved payment' + (c.pendingCount === 1 ? '' : 's') : ''}</p>
        {c.state === 'ChannelReady' && (confirming === c.id ? <div className="col" style={{gap: 8, marginTop: 10}} role="group" aria-label="Confirm channel closure">
          <p className="small" style={{margin: 0}}>Close this channel and return about <b>{money(c.localShannons)}</b> to your own CKB key? This cannot be undone.</p>
          <div className="row wrap" style={{gap: 8}}><Button tone="danger" small busy={busy} onClick={() => guard(async () => { await externalWallet('/close', {channelId: c.id, confirm: true}); setConfirming(null); setNote('Closing requested. This usually takes a few minutes; this page keeps checking.'); await refresh(); })}>Close to my CKB key</Button><Button tone="line" small onClick={() => setConfirming(null)}>Keep it open</Button></div></div>
          : <Button tone="danger" small style={{marginTop: 10}} disabled={unresolved} onClick={() => setConfirming(c.id)}>Close this channel…</Button>)}
        {c.state === 'ChannelReady' && unresolved && <p className="tiny faint" style={{margin: '6px 0 0'}}>{c.pendingCount === null ? 'Payment status is unavailable, so closing is paused.' : 'Finish or wait for pending payments before closing.'}</p>}
        {c.state === 'ShuttingDown' && <p className="small muted" role="status" style={{margin: '8px 0 0'}}><Icon name="clock" size={16} fill={false} /> Closing. If your connector replied slowly, that is fine: it will not close twice.</p>}
        {receipts[c.id] && <p className="notice good" style={{marginTop: 10}}><Icon name="check" size={20} />{money(receipts[c.id])} returned to your CKB key, verified independently on CKB.</p>}
        {c.closeTransactionHash && <details><summary className="small">Close transaction</summary><code>{c.closeTransactionHash}</code></details>}</div>; })}
    {note && <p className="small muted" role="status" style={{marginTop: 10}}>{note}</p>}
    {channels?.some(c => c.state === 'Closed' || c.state === 'ShuttingDown') && <Button tone="line" small style={{marginTop: 10}} busy={busy} onClick={verify}>Verify returned funds on CKB</Button>}
    {closed.map((a, i) => <p key={i} className="notice good" style={{marginTop: 10}}><Icon name="check" size={20} />{money(a.closure!.returnedShannons)} returned in independently verified CKB outputs. Account closed.</p>)}
  </details>;
}

/** An approved funding route offered to this organizer. `enrollmentCodeRequired: false` means the route is claimed by proving control of the matching Pudge account instead of a code. */
type Route = {id: string; custodyDescription: string; settlementAssetId?: string; enrollmentCodeRequired?: boolean; pudgeDepositAddress?: string};

/* Treasury enrollment + funded programme creation (organizer). */
export function TreasuryPanel({communityId, run, refresh, compact}: {communityId: string; run: Run; refresh: () => Promise<void>; compact?: boolean}) {
  const t = useFetch(() => api<any[]>('/communities/' + communityId + '/treasuries'), [communityId]);
  const treasuries = t.value ?? [];
  const eligible = useFetch(() => api<Route[]>('/communities/' + communityId + '/treasury-routes'), [communityId]);
  const routes = eligible.value ?? [];
  useEffect(() => {
    const refreshRoutes = () => { void eligible.reload().catch(() => {}); };
    window.addEventListener('focus', refreshRoutes);
    return () => window.removeEventListener('focus', refreshRoutes);
  }, [eligible.reload]);
  const [busy, act] = useAction(run);
  const {get} = useAssets(), treasuryAsset = useTreasuryAssetId();
  const [tid, setTid] = useState(''), [routeId, setRouteId] = useState('');
  const chosen = treasuries.find(x => x.treasury_id === tid) ?? treasuries[0], chosenAsset = get(treasuryAsset(chosen));
  const symOf = (id?: string) => get(id)?.symbol ?? 'an unknown asset';
  const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
  return <div className="col">
    <details className="more" open={compact ? undefined : !treasuries.length && !t.loading}><summary>{treasuries.length ? 'Funding account connected' : compact ? 'Connect a funding account' : 'Connect a funding account'}</summary>
      <ol className="small muted" style={{margin: '8px 0 0', paddingLeft: 20, display: 'grid', gap: 4}}>
        <li><b>Prove the account is yours.</b> {routes.some(r => r.enrollmentCodeRequired === false) ? 'Your Pudge account is verified, so the routes below are claimed without a code.' : <> <a href="/app/wallet?for=payout" target="_blank" rel="noreferrer">Verify your Pudge account in Funds (opens a new tab)</a>, then return here to see your approved routes. If you were issued a route ID and code, enter them below.</>}</li>
        <li><b>Choose an approved route.</b> A route is a funding account the Twillby team has checked and admitted. It fixes the currency your campaign is paid in.</li>
        <li><b>Add funds, then wait.</b> A deposit only counts once the payment network shows spendable capacity. That can take a few minutes, and the Funding panel says when it is ready.</li>
        <li><b>Make sure an expert can be paid.</b> Services in this currency need a provider who has enabled it. The Funding panel lists who can.</li>
      </ol>
      {(() => {
        const chosenRoute = routes.find(r => r.id === routeId) ?? routes[0];
        const needsCode = routes.length ? chosenRoute?.enrollmentCodeRequired !== false : true;
        return <form className="form" style={{marginTop: 10}} onSubmit={e => { const d = form(e); void act(async () => { await api('/communities/' + communityId + '/treasury-enrollments', 'POST', needsCode ? d : {routeId: d.routeId}); await t.reload(); }); }}>
          {routes.length ? <label className="field">Approved funding route<select name="routeId" value={chosenRoute?.id} onChange={e => setRouteId(e.target.value)}>{routes.map(route => <option key={route.id} value={route.id}>{route.custodyDescription}{route.settlementAssetId && route.settlementAssetId !== 'CKB' ? ' · paid in ' + symOf(route.settlementAssetId) : ' · paid in CKB'}</option>)}</select></label> :
          <><p className="notice" role="status" style={{margin: 0}}><Icon name="clock" size={18} fill={false} /><span><b>No approved route for your account yet.</b> If the Twillby team gave you a route ID and code, enter them below. If you already verified the account and it still has no approved route, ask the Twillby team to admit the funded route before trying again.</span></p>
          <label className="field">Route ID from Twillby<input name="routeId" required /></label></>}
          {needsCode ? <label className="field">One-time enrollment code<input name="code" type="password" autoComplete="off" required /></label>
            : <p className="small muted" style={{margin: 0}}>No code needed. Twillby checks that your verified Pudge account matches this route{chosenRoute?.settlementAssetId && chosenRoute.settlementAssetId !== 'CKB' ? ' and that it holds ' + symOf(chosenRoute.settlementAssetId) : ''}.</p>}
          <Button tone="soft" busy={busy}>Connect this account</Button></form>;
      })()}
      {treasuries.map(x => <details key={x.treasury_id} style={{marginTop: 10}}><summary className="small">Custody details</summary><p className="small muted">{x.custody_description}. Campaigns funded from it are paid in {symOf(treasuryAsset(x))}.</p><code>{x.node_public_key}</code></details>)}
    </details>
    {treasuries.length > 0 && <details className="more"><summary>New funded programme</summary>
      <form className="form" onSubmit={e => { const d = form(e); void act(async () => { await api('/communities/' + communityId + '/programmes', 'POST', {...d, assetId: chosenAsset?.id, allocation: parseUnits(d.allocation, chosenAsset!)}); await refresh(); }); }}>
        <label className="field">Treasury<select name="treasuryId" value={chosen?.treasury_id} onChange={e => setTid(e.target.value)}>{treasuries.map(x => <option key={x.treasury_id} value={x.treasury_id}>{x.custody_description} · {symOf(treasuryAsset(x))}</option>)}</select></label>
        <label className="field">Programme name<input name="name" required /></label>
        <label className="field">Allocation ({chosenAsset?.symbol ?? '?'})<input name="allocation" inputMode="decimal" required /><small>A spending limit, in {chosenAsset?.symbol ?? 'the treasury asset'}. The campaign is paid in this asset for good. Every reservation also checks the account's real capacity.</small></label>
        {chosenAsset && <AssetNote asset={chosenAsset} />}
        <Button tone="primary" busy={busy} disabled={!chosenAsset}>Create programme draft</Button></form></details>}
  </div>;
}

/* Provider enrollment. */
export function ProviderEnroll({run, refresh, open, label = 'Enroll as a provider'}: {run: Run; refresh: () => Promise<void>; open?: boolean; label?: string}) {
  const f = useFetch(async () => { const [t, a] = await Promise.all([api<{id: string; destination: string; accountId: string}[]>('/commerce/provider-transports'), api<{id: string; fiber_public_key: string; network: string}[]>('/commerce/provider-accounts')]); return {t, a}; }, []);
  const [busy, act] = useAction(run);
  const [accountId, setAccountId] = useState('');
  useEffect(() => {
    const refreshAccounts = () => { void f.reload().catch(() => {}); };
    window.addEventListener('focus', refreshAccounts);
    return () => window.removeEventListener('focus', refreshAccounts);
  }, [f.reload]);
  const t = f.value?.t ?? [], a = f.value?.a ?? [];
  const account = a.find(x => x.id === accountId) ?? a[0];
  // The server returns only service connections that match the caller's own verified accounts. One match needs no choice from the person.
  const mine = t.filter(x => x.accountId === account?.id);
  return <details className="more" open={open}><summary>{label}</summary>
    {f.error ? <p className="notice warn" role="status">Payout readiness is unavailable. <button className="link" onClick={() => void f.reload().catch(() => {})}>Check again</button></p> : f.loading ? <p role="status">Checking your payout account and service connection…</p> : !a.length ? <p className="notice" style={{marginTop: 10}}>You need a verified receiving account first. <a href="/app/wallet?for=payout" target="_blank" rel="noreferrer">Verify one in Funds (opens a new tab)</a>, then return here.</p> :
      <form className="form" style={{marginTop: 10}} onSubmit={e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; void act(async () => { await api('/commerce/provider-enrollments', 'POST', {name: d.name, accountId: account!.id, ...(mine.length > 1 ? {transportId: d.transportId} : {})}); await refresh(); await f.reload(); }); }}>
        <label className="field">Provider name<input name="name" maxLength={120} required /><small>Shown to sponsors and customers.</small></label>
        {a.length > 1 && <label className="field">Your verified receiving account<select value={account!.id} onChange={e => setAccountId(e.target.value)}>{a.map(x => <option key={x.id} value={x.id}>{x.network} · …{x.fiber_public_key.slice(-8)}</option>)}</select></label>}
        {mine.length === 0 ? <p className="notice warn" role="status"><Icon name="alert" size={20} /><span>Your verified account is not yet matched to an approved Twillby service connection. The Twillby team admits your account's service endpoint once, and then enrollment works here. Give the team your verified account ending {account!.fiber_public_key.slice(-8)} and its network ({account!.network}). Return here to check again after approval.</span></p>
          : mine.length === 1 ? <p className="small muted" style={{margin: 0}}><Icon name="check" size={16} fill={false} /> Your account matches an approved service connection. Twillby checks the service connection and the signer before enrolling it.</p>
          : <label className="field">Approved service connection<select name="transportId">{mine.map(x => <option key={x.id} value={x.id}>{x.id} · …{x.destination.slice(-8)}</option>)}</select></label>}
        <Button tone="primary" busy={busy} disabled={mine.length === 0}>Verify and enroll</Button></form>}
  </details>;
}

/* Live programme allocation: exact ledger values; only the drawing uses bounded proportions. */
export function Budget({id}: {id: string}) {
  const b = useFetch(() => api<any>('/commerce/programmes/' + id + '/budget'), [id], 3000);
  const money = useAssetMoney(b.value?.settlementAssetId);
  if (!b.value) return b.loading ? <div className="skel" style={{height: 150}} /> : null;
  const v = b.value;
  if (!money.asset) return <div className="panel" role="alert"><b>Budget hidden</b><p className="muted small" style={{margin: 0}}>This campaign is funded in an asset this version of Twillby does not recognise, so its amounts are not shown rather than guessed.</p></div>;
  const allocation = BigInt(v.allocation);
  return <div className="panel" aria-label="Campaign budget">
    <div className="row between wrap"><div className="row" style={{alignItems: 'baseline', gap: 8}}><b className="num" style={{fontSize: '1.6rem'}}>{money(v.allocation)}</b><span className="muted">campaign budget</span></div>
      <span className="tag faint" role="status">{b.error ? 'Update delayed' : 'Updated ' + new Date(v.observedAt).toLocaleTimeString()}</span></div>
    <div style={{marginTop: 14}}><BudgetBar assetId={v.settlementAssetId} allocation={allocation} spent={BigInt(v.spent)} held={BigInt(v.reserved)} tasks={BigInt(v.task_reserved)} /></div>
    {v.uncommitted_allocation != null && (() => {
      const promised = BigInt(v.unreserved_permissions ?? '0'), uncommitted = BigInt(v.uncommitted_allocation), free = uncommitted > promised ? uncommitted - promised : 0n;
      if (v.unreserved_permissions == null) return null;
      const rows: [string, string, string][] = [['Promised to customers', v.unreserved_permissions, 'Allowances not spent yet'], ['Open for new customers', String(free), 'Safe to put into new invitations']];
      return <dl className="breakdown" style={{marginTop: 14}}>{rows.map(([k, val, hint]) => <div key={k}><dt>{k}{hint && <small>{hint}</small>}</dt><dd className="num">{money(val)}</dd></div>)}</dl>;
    })()}
    {v.funded_liquidity != null && v.uncommitted_allocation != null && BigInt(v.funded_liquidity) < BigInt(v.uncommitted_allocation) && <p className="notice" role="status" style={{marginTop: 12}}>Your funding account can cover {money(v.funded_liquidity)} right now, less than the budget left. Add funds before inviting more customers.</p>}
    {'chainCapacity' in v && v.settlementAssetId !== 'CKB' && <p className="small muted" style={{marginTop: 12}}>Channel collateral (CKB the account keeps for payments): {v.chainCapacity == null ? 'not observed yet' : formatUnits(v.chainCapacity, CKB)}.</p>}
    {v.outstanding_reward_shannons != null && BigInt(v.outstanding_reward_shannons) > 0n && <p className="notice" style={{marginTop: 12}}><b>{money(v.outstanding_reward_shannons)}</b> in approved rewards not yet paid out.</p>}
    <p className="tiny faint" style={{marginTop: 12}}>The budget is your spending limit. Each payment also checks that your funding account can cover it. Customers who pay from their own account do not use it.</p>
    {!!v.recent?.length && <details className="more" style={{marginTop: 12}}><summary>Recent payments</summary>{v.recent.map((r: any) => <div className="item" key={r.id}><span className="grow">{r.label}<br /><small>{new Date(r.at).toLocaleString()}</small></span><b className="num">{money(r.amount)}</b></div>)}</details>}
  </div>;
}
