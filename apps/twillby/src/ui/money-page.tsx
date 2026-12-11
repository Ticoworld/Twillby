import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import type {MemberReward} from '../consumer-data.js';
import {Icon, Mark} from './art.js';
import {useAssets} from './assets.js';
import {Amount, Button, Empty, ErrorPanel, Sheet, Skeletons, money, sponsoredTotals, useApp, useAction} from './core.js';
import {networkName, useEarnings} from './earnings.js';
import {BrowserAccount, ExternalAccount, OwnerAccount} from './panels.js';
import {ActivityRow} from './widgets.js';

const STAGE: Record<string, [number, string]> = {approved_unpaid: [1, 'Approved · promised, not yet yours'], payout_pending: [2, 'Paying out'], ambiguous: [2, 'Checking payment · do not retry'], paid: [3, 'Received · yours']};
function Thread({stage}: {stage: number}) {
  return <span aria-hidden="true" style={{display: 'inline-flex', alignItems: 'center', gap: 0}}>{[1, 2, 3].map(i => <React.Fragment key={i}>{i > 1 && <span style={{width: 18, height: 3, background: i <= stage ? 'var(--mint)' : 'var(--line-2)', borderRadius: 2}} />}<span style={{width: 12, height: 12, borderRadius: '50%', background: i <= stage ? 'var(--mint)' : 'transparent', border: i <= stage ? 0 : '2px dashed var(--sun)'}} /></React.Fragment>)}</span>;
}

export function Money() {
  const {data, run, toast, mine} = useApp();
  const d = data!;
  const earn = useEarnings();
  const payoutSetup = location.search.includes('for=payout');
  const [tools, setTools] = useState(false);
  const [payout, setPayout] = useState<MemberReward | null>(null);
  const [busy, act] = useAction(run);
  const s = earn.summary;
  const hasAccount = !!s?.accounts?.some(a => a.state !== 'closed');
  // Someone sent here to get paid sees the connect steps at once, unless an account is already connected.
  useEffect(() => { if (payoutSetup && s && !hasAccount) setTools(true); }, [!!s, hasAccount]);
  const shared = Object.entries(d.activation).flatMap(([pid, a]) => a.allowances.map(al => ({al, milestone: a.milestone, view: d.programmes.find(v => v.programme.id === pid)}))).filter(x => x.view);
  const covered = new Set(shared.map(x => x.view!.programme.id));
  const grants = d.access.map(g => ({g, offer: d.programmes.flatMap(v => v.offers).find(o => o.id === g.offer_id)})).filter(x => x.offer && !covered.has(d.programmes.find(v => v.offers.some(o => o.id === x.g.offer_id))?.programme.id ?? ''));
  const allowances = sponsoredTotals(d), {fmt} = useAssets();
  const pendingN = s ? BigInt(s.rewards.payout_pending_shannons) + BigInt(s.rewards.needs_reconciliation_shannons) : 0n;
  const reload = async () => { await earn.reload(); };
  const reconcile = (r: MemberReward) => void act(async () => {
    const result = await api<{state: string}>('/member/reward-payouts/' + r.payout_attempt_id + '/reconcile', 'POST', {});
    if (['failed', 'settled'].includes(result.state)) localStorage.removeItem('twillby:reward-payout:' + r.id);
    await reload(); toast('Payment status: ' + result.state);
  });
  return <div className="page">
    <div className="page-head"><div><h1>{payoutSetup ? "Payouts" : "Funds"}</h1></div><Button tone="soft" small onClick={() => setTools(true)}><Icon name="shield" size={16} fill={false} />Account</Button></div>
    <div className="hello" style={payoutSetup ? {gridTemplateColumns: 'minmax(0,1fr)', maxWidth: 680} : undefined}>
      {!payoutSetup && <div className="panel col allow"><span className="eyebrow">Covered by your sponsors</span>{allowances.length ? allowances.map(t => <b className="num allow-n" key={t.assetId}>{fmt(t.assetId)(String(t.amount))}</b>) : <b className="num allow-n">{money('0')}</b>}<p className="small muted" style={{margin: 0}}>available for help. Sponsors pay experts directly.</p></div>}
      <div className="panel col allow">
        {earn.ready ? <><span className="eyebrow">Your own account</span><b className="num allow-n">{money(earn.ready.observedLocalShannons ?? '0')}</b><p className="small muted" style={{margin: 0}}>in your own account · {networkName(earn.ready.network)}</p></> :
          <><span className="display" style={{fontSize: '1.5rem'}}>{s?.accounts.some(a => a.state === 'provisioning') ? 'Setting up your account' : 'No personal account yet'}</span><p>{payoutSetup ? 'Sponsors pay you here once it is verified. Without it you cannot be paid.' : 'Optional. Sponsored help works without one.'}</p></>}
        <button className="link" style={{textAlign: 'left', marginTop: 4}} onClick={() => setTools(true)}>{earn.ready ? 'Manage account' : payoutSetup ? 'Add payout account' : 'Set up'}</button></div>
    </div>

    <div className="split" style={payoutSetup ? {display: 'block', maxWidth: 680} : undefined}>
      <div className="col" style={{gap: 6, minWidth: 0}}>
    {!payoutSetup && (shared.length > 0 || grants.length > 0) && <section className="section"><header><h2>Sponsored access</h2></header><div className="grid" style={{gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))'}}>
      {shared.map(({al, milestone, view}) => { const money = fmt(view!.programme.settlementAssetId), lim = BigInt(al.spending_limit), left = BigInt(al.remaining); const gone = al.revoked_at ? 'Withdrawn by your sponsor' : Date.parse(al.expires_at) <= Date.now() ? 'Expired' : '';
        return <div className="panel" key={al.id}><span className="pay sponsored">{view!.community.name}</span><h3 style={{margin: '6px 0 4px'}}>{view!.programme.name}</h3>
          <p className="small muted" style={{margin: '0 0 10px'}}>{gone || 'One shared allowance across ' + al.offers.filter(o => !o.revoked_at).length + ' experts · until ' + new Date(al.expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</p>
          <div className="bar"><i style={{width: (lim > 0n ? Number(left * 100n / lim) : 0) + '%', background: 'var(--sun)'}} /></div><div className="row between small muted" style={{marginTop: 8}}><span><b className="num" style={{color: 'var(--ink)'}}>{money(String(left))}</b> left</span><span>of {money(al.spending_limit)}</span></div>
          {BigInt(al.reserved) > 0n && <p className="tiny faint" style={{marginTop: 6}}>{money(al.reserved)} reserved for ongoing work</p>}
          {milestone && <p className="tiny faint" style={{marginTop: 6}}>Goal: {milestone.definition}</p>}</div>; })}
      {grants.map(({g, offer}) => { const money = fmt(offer!.settlementAssetId), lim = BigInt(g.spending_limit), left = lim - BigInt(g.spent) - BigInt(g.reserved);
        return <div className="panel" key={g.offer_id}><span className="pay sponsored">Sponsor-paid pass</span><h3 style={{margin: '6px 0 10px'}}>{offer!.title}</h3>
          <div className="bar"><i style={{width: (lim > 0n ? Number((left > 0n ? left : 0n) * 100n / lim) : 0) + '%', background: 'var(--sun)'}} /></div><div className="row between small muted" style={{marginTop: 8}}><span><b className="num" style={{color: 'var(--ink)'}}>{money(String(left > 0n ? left : 0n))}</b> left</span><span>of {money(g.spending_limit)}</span></div></div>; })}</div></section>}

    {!payoutSetup && <section className="section"><header><h2>Activity</h2></header>
      {mine.length === 0 ? <Empty spot="activity" title="Nothing yet"><p>Sessions, reviews and purchases appear here with receipts.</p></Empty> : <div className="panel list" style={{padding: '4px 16px'}}>{mine.map(({view, item}) => <ActivityRow key={item.id} view={view} item={item} />)}</div>}</section>}

      </div>
      <aside className="side">
    {(earn.loading || earn.error || earn.rewards.length > 0 || (s && (BigInt(s.rewards.settled_lifetime_shannons) > 0n || BigInt(s.rewards.approved_unpaid_shannons) > 0n))) && <section className="section"><header><h2>Earnings</h2>{s && <span className="small muted">Earned so far <b className="num">{money(s.rewards.settled_lifetime_shannons)}</b></span>}</header>
      {earn.loading ? <Skeletons rows={2} h={74} /> : earn.error && !s ? <ErrorPanel message="Earnings could not be loaded right now." retry={() => void reload()} /> : <>
        {s && (BigInt(s.rewards.approved_unpaid_shannons) > 0n || pendingN > 0n) && <div className="panel flat row wrap" style={{marginBottom: 12, outline: '2px dashed var(--sun)', outlineOffset: -2, background: 'transparent'}}>
          <div className="grow"><span className="pay unpaid">Approved, not yet yours</span><div className="num" style={{fontSize: '1.4rem'}}>{money(s.rewards.approved_unpaid_shannons)}</div></div>
          {pendingN > 0n && <div><span className="pay sponsored">Being checked</span><div className="num" style={{fontSize: '1.4rem'}}>{money(String(pendingN))}</div></div>}
          <p className="small muted" style={{flexBasis: '100%'}}>Yours once it settles.</p></div>}
        {earn.rewards.length === 0 ? <Empty spot="earnings" title="No rewards yet"><p>Complete a funded contribution and approved rewards show up here, step by step.</p><a className="btn soft" href="/app/explore">Find ways to earn</a></Empty> :
          <div className="panel list" style={{padding: '4px 16px'}}>{earn.rewards.map(r => { const [st, label] = STAGE[r.state] ?? [1, r.state]; return <div className="item" key={r.id} style={{flexWrap: 'wrap'}}>
            <span className="dot mint"><Icon name="task" size={20} /></span><span className="grow"><b>{r.title}</b><small>{label}</small></span><span className="col" style={{alignItems: 'flex-end', gap: 6}}><span className="num">{money(r.amount_shannons)}</span><Thread stage={st} /></span>
            {r.state === 'approved_unpaid' && s?.rewardPayoutEnabled && <div style={{flexBasis: '100%'}}><Button tone="mint" small onClick={() => setPayout(r)}>Receive reward</Button></div>}
            {r.payout_attempt_id && ['payout_pending', 'ambiguous'].includes(r.state) && <div style={{flexBasis: '100%'}}><Button tone="soft" small busy={busy} onClick={() => reconcile(r)}>Check payment status</Button></div>}
          </div>; })}</div>}
        {s?.accounts.filter(a => a.closure).map((a, i) => <p key={i} className="notice good" style={{marginTop: 12}}><Icon name="check" size={20} />Verified withdrawal · {money(a.closure!.returnedShannons)}</p>)}
      </>}
    </section>}

      </aside>
    </div>

    <Sheet open={tools} onClose={() => setTools(false)} title={payoutSetup ? 'Payout account' : 'Your account'}>
      <p className="small muted">{payoutSetup && hasAccount ? 'Your payout account is connected. Withdraw or close it below. Earnings from sponsors arrive here as work is delivered.' : payoutSetup ? 'You need a payout account to be paid for your services. Add a Fiber account you control and prove it is yours by signing a small test invoice. You never pay that invoice.' : 'Optional. Sponsored help and rewards work without any of this.'}</p>
      <BrowserAccount onChange={reload} />
      <OwnerAccount run={run} onChange={async () => { await reload(); }} />
      <ExternalAccount run={run} summary={s} reload={reload} notify={m => toast(m)} />
    </Sheet>
    <PayoutSheet reward={payout} onClose={() => setPayout(null)} reload={reload} />
  </div>;
}

function PayoutSheet({reward, onClose, reload}: {reward: MemberReward | null; onClose: () => void; reload: () => Promise<void>}) {
  const {run, toast} = useApp();
  const [busy, act] = useAction(run);
  return <Sheet open={!!reward} onClose={onClose} title="Receive your reward">
    {reward && <form className="form" onSubmit={e => { e.preventDefault(); const invoice = String(new FormData(e.currentTarget).get('invoice')).trim(); void act(async () => {
      const key = 'twillby:reward-payout:' + reward.id; const previous = localStorage.getItem(key);
      const request = previous ? JSON.parse(previous) : {invoice, idempotencyKey: crypto.randomUUID()};
      if (request.invoice !== invoice) throw Error('Check the existing payout before using a different invoice.');
      localStorage.setItem(key, JSON.stringify(request));
      await api('/member/account/refresh', 'POST', {}); await api('/member/rewards/' + reward.id + '/payout', 'POST', request);
      await reload(); onClose(); toast('Payout requested. We will confirm it once it settles.');
    }); }}>
      <p className="muted">Create a receiving invoice for <b>{money(reward.amount_shannons)}</b> in your own account and paste it here. The community treasury pays it directly to you.</p>
      <label className="field">Receiving invoice<textarea name="invoice" maxLength={10000} required /></label>
      <Button tone="mint" busy={busy}>{busy ? 'Requesting…' : 'Request payout'}</Button></form>}
  </Sheet>;
}
