import React from 'react';
import {api} from '../api.js';
import {Icon} from './art.js';
import {Button, money, useFetch} from './core.js';

type Treasury = {treasury_id: string; custody_description: string};
type Dedicated = {network: string; asset: string; pudgeDepositAddress?: string; custodyDescription: string; availableShannons: string; reservedShannons: string; observedAt: string};
type Reading = {kind: 'shared'} | {kind: 'dedicated'; d: Dedicated} | {kind: 'unavailable'} | {kind: 'error'};

async function read(community: string, t: Treasury): Promise<Reading> {
  try { return {kind: 'dedicated', d: await api<Dedicated>(`/communities/${community}/treasuries/${t.treasury_id}/funding`)}; }
  catch (e) {
    const status = (e as {status?: number}).status;
    if (status === 404) return {kind: 'shared'};
    if (status === 503) return {kind: 'unavailable'};
    return {kind: 'error'};
  }
}

/** Where a campaign's money comes from, in plain terms. Never shows a failed reading as zero. */
export function FundingPanel({communityId}: {communityId: string}) {
  const f = useFetch(async () => {
    const list = await api<Treasury[]>(`/communities/${communityId}/treasuries`);
    return Promise.all(list.map(async t => ({t, r: await read(communityId, t)})));
  }, [communityId], 60000);
  if (f.loading && !f.value) return <div className="skel" style={{height: 110}} />;
  const rows = f.value ?? [];
  if (!rows.length) return null;
  return <div className="panel funding" aria-label="Funding source">
    <div className="row between wrap"><h2 style={{margin: 0}}>Funding</h2><Button tone="soft" small onClick={() => void f.reload()}><Icon name="refresh" size={16} fill={false} />Check again</Button></div>
    {rows.map(({t, r}) => <Source key={t.treasury_id} t={t} r={r} />)}
  </div>;
}

function Source({t, r}: {t: Treasury; r: Reading}) {
  const [copied, setCopied] = React.useState(false);
  const addr = r.kind === 'dedicated' ? r.d.pudgeDepositAddress : undefined;
  return <div className="fund-src">
    <div className="row wrap" style={{gap: 8, alignItems: 'center'}}>
      <b>{r.kind === 'dedicated' ? 'Your own funded account' : r.kind === 'unavailable' ? 'Dedicated funding' : 'Twillby testnet funding'}</b>
      <span className={'tag ' + (r.kind === 'dedicated' || r.kind === 'unavailable' ? 'violet' : 'sun')}>{r.kind === 'dedicated' || r.kind === 'unavailable' ? 'Dedicated' : 'Shared'}</span>
    </div>
    {r.kind === 'shared' && <p className="small muted">Test funds paid from Twillby&apos;s shared account, capped for this campaign. They can&apos;t be withdrawn. Each payment still checks real capacity first.</p>}
    {r.kind === 'dedicated' && <>
      <dl className="breakdown">
        <div><dt>Available now</dt><dd className="num">{money(r.d.availableShannons)}</dd></div>
        <div><dt>Held for open help</dt><dd className="num">{money(r.d.reservedShannons)}</dd></div>
      </dl>
      <p className="small muted">Read live from the payment network at {new Date(r.d.observedAt).toLocaleTimeString()}. Only your campaigns draw on this account. {t.custody_description}</p>
      {addr && <div className="deposit"><small className="muted">Top up by sending test CKB on {r.d.network} to</small>
        <div className="row"><code className="addr">{addr}</code><Button tone="soft" small onClick={() => { void navigator.clipboard?.writeText(addr).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? 'Copied' : 'Copy'}</Button></div>
        <small className="muted">A deposit becomes spendable once the payment route has enough outbound capacity. That can take a while.</small></div>}
    </>}
    {r.kind === 'unavailable' && <p className="notice" role="status"><Icon name="clock" size={18} fill={false} /><span><b>Balance temporarily unavailable.</b> Twillby could not confirm the live balance just now. This does not mean it is zero. Check again in a moment.</span></p>}
    {r.kind === 'error' && <p className="notice bad" role="alert">The funding source could not be read. Try again in a moment.</p>}
  </div>;
}
