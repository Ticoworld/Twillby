import React from 'react';
import {api} from '../api.js';
import {CKB_ID} from '../asset.js';
import {Icon} from './art.js';
import {AssetNote, useAssets, useTreasuryAssetId} from './assets.js';
import {Button, ErrorPanel, useFetch} from './core.js';

type Treasury = {treasury_id: string; custody_description: string; settlementAssetId?: string};
/** One funding reading. CKB treasuries report the legacy shannon fields; others report `available`/`reserved` in the treasury's asset.
 *  `chainCapacity` is the CKB collateral the account holds for channels and is reported on its own. null or missing means not observed, never zero. */
type Dedicated = {network: string; settlementAssetId?: string; asset?: string; pudgeDepositAddress?: string; depositAddress?: string; custodyDescription: string;
  availableShannons?: string; reservedShannons?: string; available?: string | null; reserved?: string | null; chainCapacity?: string | null; observedAt?: string | null};
type Reading = {kind: 'shared'} | {kind: 'dedicated'; d: Dedicated} | {kind: 'unavailable'} | {kind: 'error'};
type Receiving = {settlementAssetId: string; providers: {id: string; name: string; canReceive: boolean; hasPublishedService: boolean}[]};

async function read(community: string, t: Treasury): Promise<Reading> {
  try { return {kind: 'dedicated', d: await api<Dedicated>(`/communities/${community}/treasuries/${t.treasury_id}/funding`)}; }
  catch (e) {
    const status = (e as {status?: number}).status;
    if (status === 404) return {kind: 'shared'};
    if (status === 503) return {kind: 'unavailable'};
    return {kind: 'error'};
  }
}

/** Where a campaign's money comes from, in plain terms, and who can be paid from it. Never shows a failed or pending reading as zero. */
export function FundingPanel({communityId, programmeId, assetId}: {communityId: string; programmeId?: string; assetId?: string}) {
  const treasuryAsset = useTreasuryAssetId();
  const f = useFetch(async () => {
    const list = await api<Treasury[]>(`/communities/${communityId}/treasuries`);
    return Promise.all(list.map(async t => ({t, r: await read(communityId, t)})));
  }, [communityId], 60000);
  if (f.error && !f.value) return <ErrorPanel message="We couldn’t load campaign funding." retry={() => void f.reload()} />;
  if (f.loading && !f.value) return <div className="skel" style={{height: 110}} />;
  // A campaign draws on funding in its own asset only, so other treasuries of the community are not part of its picture.
  const rows = (f.value ?? []).filter(({t, r}) => !assetId || ((r.kind === 'dedicated' ? r.d.settlementAssetId ?? r.d.asset : undefined) ?? treasuryAsset(t)) === assetId);
  if (!rows.length) return null;
  return <div className="panel funding" aria-label="Funding source">
    <div className="row between wrap"><h2 style={{margin: 0}}>Funding</h2><Button tone="soft" small onClick={() => void f.reload()}><Icon name="refresh" size={16} fill={false} />Check again</Button></div>
    {f.error && <p className="notice warn" role="status">Funding information may be out of date.</p>}
    {rows.map(({t, r}) => <Source key={t.treasury_id} t={t} r={r} />)}
    {programmeId && <Receiving programmeId={programmeId} />}
  </div>;
}

/** Repeated names collapse to one with a count. */
const names = (ps: {name: string}[]) => [...ps.reduce((m, p) => m.set(p.name, (m.get(p.name) ?? 0) + 1), new Map<string, number>())].map(([n, c]) => c > 1 ? `${n} (${c})` : n).join(', ');

/** Which payout accounts can actually be paid in this campaign's asset. A service from anyone else cannot be published into it. */
function Receiving({programmeId}: {programmeId: string}) {
  const q = useFetch(() => api<Receiving>(`/commerce/programmes/${programmeId}/receiving-providers`), [programmeId], 60000);
  const {get} = useAssets();
  const v = q.value;
  if (q.error) return <ErrorPanel message="We couldn’t check which experts can be paid." retry={() => void q.reload()} />;
  if (!v) return <p className="muted small" role="status">Checking which experts can be paid…</p>;
  const asset = get(v.settlementAssetId);
  if (v.settlementAssetId === CKB_ID && v.providers.every(p => p.canReceive)) return null;
  const can = v.providers.filter(p => p.canReceive), cannot = v.providers.filter(p => !p.canReceive);
  return <div className="fund-src" aria-label="Who can be paid">
    <b>Who can be paid in {asset?.symbol ?? 'this currency'}</b>
    {can.length ? <p className="small" style={{margin: 0}}>{names(can)} can receive it{can.some(p => !p.hasPublishedService) ? '. Invite an expert on the Experts tab to publish a service.' : '.'}</p>
      : <p className="notice warn" role="status" style={{margin: 0}}><Icon name="alert" size={18} fill={false} /><span>No expert can receive {asset?.symbol ?? 'this currency'} yet. Ask Twillby to help an expert set up payments.</span></p>}
    {cannot.length > 0 && <p className="small muted" style={{margin: 0}}>Not enabled yet: {names(cannot)}.</p>}
  </div>;
}

function Source({t, r}: {t: Treasury; r: Reading}) {
  const [copied, setCopied] = React.useState(false);
  const {get, fmt} = useAssets(), treasuryAsset = useTreasuryAssetId();
  const id = (r.kind === 'dedicated' ? r.d.settlementAssetId ?? r.d.asset : undefined) ?? treasuryAsset(t), asset = get(id);
  const addr = r.kind === 'dedicated' ? r.d.pudgeDepositAddress ?? r.d.depositAddress : undefined;
  const legacy = r.kind === 'dedicated' && r.d.available === undefined;
  const amount = (v: string | null | undefined) => v == null ? 'Not observed yet' : fmt(id)(v);
  const available = r.kind === 'dedicated' ? (legacy ? r.d.availableShannons : r.d.available) : undefined;
  const reserved = r.kind === 'dedicated' ? (legacy ? r.d.reservedShannons : r.d.reserved) : undefined;
  return <div className="fund-src">
    <div className="row wrap" style={{gap: 8, alignItems: 'center'}}>
      <b>{r.kind === 'dedicated' ? 'Your own funded account' : r.kind === 'unavailable' ? 'Dedicated funding' : 'Twillby testnet funding'}</b>
      <span className={'tag ' + (r.kind === 'dedicated' || r.kind === 'unavailable' ? 'violet' : 'sun')}>{r.kind === 'dedicated' || r.kind === 'unavailable' ? 'Dedicated' : 'Shared'}</span>
      <span className="tag faint">Paid in {asset?.symbol ?? 'an unknown currency'}</span>
    </div>
    {!asset && <AssetNote asset={undefined} />}
    {asset && id !== CKB_ID && <AssetNote asset={asset} />}
    {r.kind === 'shared' && <p className="small muted">Test funds paid from Twillby&apos;s shared account, capped for this campaign. They can&apos;t be withdrawn. Each payment still checks real capacity first.</p>}
    {r.kind === 'dedicated' && <>
      <dl className="breakdown">
        <div><dt>Available now{asset && id !== CKB_ID ? <small>{asset.symbol} balance</small> : null}</dt><dd className="num">{amount(available)}</dd></div>
        <div><dt>Held for open help</dt><dd className="num">{amount(reserved)}</dd></div>
        {!legacy && <div><dt>Locked in payment channels<small>CKB the account keeps for payments</small></dt><dd className="num">{r.d.chainCapacity == null ? 'Not observed yet' : fmt(CKB_ID)(r.d.chainCapacity)}</dd></div>}
      </dl>
      <p className="small muted">{r.d.observedAt ? `Read live from the payment network at ${new Date(r.d.observedAt).toLocaleTimeString()}. ` : 'Not yet read from the payment network. '}Only your campaigns draw on this account. {t.custody_description}</p>
      {addr && <div className="deposit"><small className="muted">Top up by sending test {asset?.symbol ?? 'funds'} on {r.d.network} to</small>
        <div className="row"><code className="addr">{addr}</code><Button tone="soft" small onClick={() => { void navigator.clipboard?.writeText(addr).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? 'Copied' : 'Copy'}</Button></div>
        <small className="muted">A deposit becomes spendable once the payment route has enough outbound capacity. That can take a while.</small></div>}
    </>}
    {r.kind === 'unavailable' && <p className="notice" role="status"><Icon name="clock" size={18} fill={false} /><span><b>Balance temporarily unavailable.</b> Twillby could not confirm the live balance just now. This does not mean it is zero. Check again in a moment.</span></p>}
    {r.kind === 'error' && <p className="notice bad" role="alert">The funding source could not be read. Try again in a moment.</p>}
  </div>;
}
