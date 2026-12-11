import React, {useEffect, useMemo, useRef, useState} from 'react';
import {api} from '../api.js';
import {CKB_ID, formatUnits, parseUnits} from '../asset.js';
import {AssetNote, useAssets, useTreasuryAssetId} from './assets.js';
import {Icon, Mark} from './art.js';
import {MILESTONE_MAX, activationApi, explain} from './activation.js';
import {Button, ErrorPanel, kindInfo, money, useApp, useAction, useFetch} from './core.js';
import {ALLOW_DAYS, INVITE_DAYS, blankTerms, saveTermsDefaults, type Terms} from './invitations.js';
import {TreasuryPanel} from './panels.js';

const GOALS = ['A successful first API request in production', 'First project deployed and live', 'Sign-in working for their end users', 'A first payment processed in live mode'];

const STEPS = ['Goal', 'Budget', 'Review'] as const;
type F = {sponsor: string; name: string; milestone: string; budget: string; terms: Terms};
type Phase = {id: 'programme' | 'publish' | 'goal'; label: string; state: 'todo' | 'doing' | 'done' | 'failed'; error?: string};
const PHASES: Phase[] = [{id: 'programme', label: 'Reserve the budget', state: 'todo'}, {id: 'publish', label: 'Open the campaign', state: 'todo'}, {id: 'goal', label: 'Save the activation goal', state: 'todo'}];

/** Full-screen campaign journey. Left: the steps. Right: the pass a recipient will actually receive, updating as you type. */
export function CampaignWizard({open, onClose}: {open: boolean; onClose: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className="wizard" aria-label="Create a campaign" onClose={onClose} onCancel={e => { e.preventDefault(); onClose(); }}>{open && <Journey onClose={onClose} />}</dialog>;
}

function Journey({onClose}: {onClose: () => void}) {
  const {data, run, refresh, go, toast} = useApp();
  const d = data!;
  const orgs = d.communities.filter(c => c.role === 'organizer');
  const [step, setStep] = useState(0);
  const [f, setF] = useState<F>({sponsor: '', name: '', milestone: '', budget: '', terms: blankTerms()});
  const [communityId, setCommunityId] = useState(orgs[0]?.id ?? '');
  const [busy, act] = useAction(run);
  const set = (p: Partial<F>) => setF(v => ({...v, ...p}));
  const setT = (p: Partial<Terms>) => setF(v => ({...v, terms: {...v.terms, ...p}}));
  const community = orgs.find(c => c.id === communityId);
  const treasuries = useFetch(() => communityId ? api<any[]>('/communities/' + communityId + '/treasuries') : Promise.resolve([]), [communityId]);
  const funding = useFetch(() => communityId ? api<{options:{id:string;kind:string;description:string;
    max_allocation_shannons:string;already_used:boolean}[]}>('/communities/' + communityId + '/funding-options') :
    Promise.resolve({options:[]}), [communityId]);
  const grant = funding.value?.options.find(option => option.kind === 'testnet_grant' && !option.already_used &&
    option.max_allocation_shannons !== '0');
  const grantAttempt = useRef<{community:string;key:string;allocation:string}|null>(null);
  const claimGrant = () => void act(async () => {
    if (!grant) return;
    const allocation = grant.max_allocation_shannons;
    if (grantAttempt.current?.community !== communityId) {
      grantAttempt.current = {community:communityId,key:crypto.randomUUID(),allocation};
    }
    const attempt = grantAttempt.current;
    const claimed = await api<{treasury_id:string}>('/communities/' + communityId + '/funding-grants', 'POST',
      {optionId:grant.id,allocation:attempt.allocation,key:attempt.key});
    setTreasuryId(claimed.treasury_id);
    set({budget:money(attempt.allocation).replace(/ CKB$/, '').replace(/,/g, '')});
    await treasuries.reload();
  });
  const [treasuryId, setTreasuryId] = useState('');
  const tre = treasuries.value ?? [];
  useEffect(() => { if (!treasuryId && tre[0]) setTreasuryId(tre[0].treasury_id); }, [tre.length]);

  const {get} = useAssets(), treasuryAsset = useTreasuryAssetId();
  const treasury = tre.find(x => x.treasury_id === treasuryId) ?? tre[0];
  // The campaign's asset is its treasury's, fixed for good. A treasury whose asset the registry does not know blocks the step instead of defaulting to CKB.
  const assetId: string = treasuryAsset(treasury), asset = get(assetId);
  const exact = (v: string) => { try { return asset ? BigInt(parseUnits(v.trim(), asset)) : 0n; } catch { return 0n; } };
  const show = (v: string) => { try { return asset ? formatUnits(parseUnits(v.trim(), asset), asset) : 'Unavailable'; } catch { return '—'; } };
  const usedGrant = !!funding.value?.options.some(o => o.kind === 'testnet_grant' && o.already_used) && tre.length === 1 && d.programmes.some(v => v.community.id === communityId);
  const budget = exact(f.budget), per = exact(f.terms.limit), fits = per > 0n ? Number(budget / per) : 0;
  const stepOk = [
    (communityId || f.sponsor.trim().length > 1) && f.name.trim().length > 2 && f.milestone.trim().length >= 5,
    !!asset && budget > 0n && per > 0n && per <= budget && tre.length > 0 && !usedGrant,
    true,
  ];

  // activation: resumable phase machine; programme id and token survive a failed step
  const [phases, setPhases] = useState<Phase[]>(PHASES);
  const [started, setStarted] = useState(false);
  const made = useRef<{community?: string; programme?: string; token?: string}>({});
  const patch = (id: Phase['id'], p: Partial<Phase>) => setPhases(list => list.map(x => x.id === id ? {...x, ...p} : x));
  async function activate() {
    setStarted(true);
    const order = PHASES.map(p => p.id);
    for (const id of order) {
      if (phases.find(p => p.id === id)?.state === 'done') continue;
      patch(id, {state: 'doing', error: undefined});
      try {
        if (id === 'programme' && !made.current.programme) {
          const cid = made.current.community ?? communityId;
          const created = await api<{id?: string}>('/communities/' + cid + '/programmes', 'POST', {treasuryId, name: f.name.trim(), allocation: parseUnits(f.budget.trim(), asset!), assetId});
          await refresh();
          made.current.programme = created?.id ?? (await api<any[]>('/communities/' + cid + '/programmes')).find(p => p.name === f.name.trim())?.id;
          if (!made.current.programme) throw Error('The campaign was created but could not be found. Refresh and check Campaigns.');
        }
        if (id === 'publish') await api('/programmes/' + made.current.programme + '/publish', 'POST', {});
        if (id === 'goal') await activationApi.defineMilestone(made.current.programme!, f.milestone.trim());
        patch(id, {state: 'done'});
      } catch (e) { patch(id, {state: 'failed', error: explain((e as Error).message)}); return; }
    }
    if (made.current.programme) saveTermsDefaults(made.current.programme, f.terms);
    await refresh();
  }
  const finished = phases.every(p => p.state === 'done');
  const failed = phases.find(p => p.state === 'failed');

  return <div className="wz">
    <header className="wz-top"><span className="brand"><Mark size={26} /></span><b>New campaign</b><span className="grow" />
      <button className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="close" size={20} fill={false} /></button></header>
    <div className="wz-body">
      <nav className="wz-steps" aria-label="Progress">{STEPS.map((s, i) => <button key={s} className={i === step ? 'on' : i < step ? 'done' : ''} disabled={started || i > step} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Icon name="check" size={14} /> : i + 1}</span>{s}</button>)}</nav>
      <main className="wz-main">
        {step === 0 && <section key="s0" className="wz-pane"><h1>What should this campaign achieve?</h1>
          {!orgs.length ? <label className="field">Your company or project<input value={f.sponsor} onChange={e => set({sponsor: e.target.value})} placeholder="e.g. Acme API" autoFocus maxLength={80} /></label> :
            orgs.length > 1 && <label className="field">Sponsor<select value={communityId} onChange={e => setCommunityId(e.target.value)}>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
          <label className="field">Campaign name<input value={f.name} onChange={e => set({name: e.target.value})} placeholder="e.g. First deploy help" maxLength={80} autoFocus={!!orgs.length} /></label>
          <label className="field">What counts as activated?<textarea rows={3} value={f.milestone} onChange={e => set({milestone: e.target.value})} maxLength={MILESTONE_MAX} placeholder="Describe the result you want, in one sentence" />
            <small>A finished session is not activation. This is the result you count.</small></label>
          <div className="chips" role="group" aria-label="Examples">{GOALS.map(g => <button key={g} type="button" className={'chip' + (f.milestone === g ? ' on' : '')} aria-pressed={f.milestone === g} onClick={() => set({milestone: g})}>{g}</button>)}</div>
        </section>}

        {step === 1 && <section key="s1" className="wz-pane"><h1>Set the budget</h1>
          {treasuries.loading ? <div className="skel" style={{height: 90}} /> : tre.length === 0 ? <div className="col" style={{gap: 14}}>
            <p className="muted" style={{margin: 0}}>Choose where the money for this campaign comes from. Customers never pay or need a wallet either way.</p>
            {grant ? <div className="panel col fund-choice"><div className="row between wrap"><b>Twillby testnet funding</b><span className="tag sun">Shared</span></div>
              <small className="muted">Start now with up to {money(grant.max_allocation_shannons)} of test CKB. No wallet, code or deposit. {grant.description}</small>
              <Button tone="primary" busy={busy} onClick={claimGrant}>Use {money(grant.max_allocation_shannons)} of testnet funding</Button></div>
              : funding.value?.options.some(o => o.kind === 'testnet_grant') ? <p className="notice">Your free testnet funding has been used or the pool is exhausted. Connect your own funded account below.</p> : null}
            <div className="panel col fund-choice"><div className="row between wrap"><b>Your own funded account</b><span className="tag violet">Dedicated</span></div>
              <small className="muted">Use a dedicated funded Pudge account. Prove control of its signer and connect the route once it is approved. Routes assigned by code can still be connected here.</small>
              <TreasuryPanel compact communityId={communityId} run={run} refresh={async () => { await refresh(); await treasuries.reload(); }} /></div></div> : <>
            {usedGrant && <div className="panel col fund-choice"><b>Your shared testnet funding already backs a campaign</b><small className="muted">It supports one campaign. To open another, connect your own funded account.</small>
              <TreasuryPanel compact communityId={communityId} run={run} refresh={async () => { await refresh(); await treasuries.reload(); }} /></div>}
            <label className="field">Total budget<span className="unit"><input value={f.budget} onChange={e => set({budget: e.target.value})} inputMode="decimal" placeholder="e.g. 500" autoFocus /><i>{asset?.symbol ?? '?'}</i></span><small>A spending limit, in {asset?.symbol ?? 'the treasury asset'}. The campaign is paid in this asset for good. Each payment also checks real treasury capacity.</small></label>
            <label className="field">Allowance per customer<span className="unit"><input value={f.terms.limit} onChange={e => setT({limit: e.target.value})} inputMode="decimal" placeholder="e.g. 20" /><i>{asset?.symbol ?? '?'}</i></span><small>What one customer can spend across every approved service.{assetId === CKB_ID ? ' A review is typically 5 to 15 CKB.' : ''}</small></label>
            <div className="two">
              <label className="field">Link works for<select value={f.terms.inviteDays} onChange={e => { const n = Number(e.target.value); setT({inviteDays: n, allowDays: Math.max(f.terms.allowDays, n)}); }}>{INVITE_DAYS.map(n => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}</option>)}</select></label>
              <label className="field">Allowance lasts<select value={f.terms.allowDays} onChange={e => setT({allowDays: Number(e.target.value)})}>{ALLOW_DAYS.filter(n => n >= f.terms.inviteDays).map(n => <option key={n} value={n}>{n} days</option>)}</select></label></div>
            {asset && assetId !== CKB_ID && <AssetNote asset={asset} />}
            {!asset && <AssetNote asset={undefined} />}
            {per > budget && budget > 0n && <p className="notice bad" role="alert">One customer's allowance is more than the whole budget.</p>}
            {per > 0n && budget >= per && <p className="fits"><b>{fits}</b> {fits === 1 ? 'customer' : 'customers'} can be fully covered.</p>}
            {tre.length > 1 && <label className="field">Funding treasury<select value={treasuryId} onChange={e => setTreasuryId(e.target.value)}>{tre.map(x => <option key={x.treasury_id} value={x.treasury_id}>{x.custody_description} · {get(treasuryAsset(x))?.symbol ?? 'unknown asset'}</option>)}</select></label>}
          </>}
        </section>}

        {step === 2 && <section key="s2" className="wz-pane"><h1>{finished ? 'Your campaign is open' : 'Review and open'}</h1>
          {!started && <dl className="sum">
            <div><dt>Campaign</dt><dd>{f.name || '—'}</dd></div><div><dt>Goal</dt><dd>{f.milestone || '—'}</dd></div>
            <div><dt>Budget</dt><dd className="num">{show(f.budget || '0')}</dd></div>
            <div><dt>Per customer</dt><dd className="num">{show(f.terms.limit || '0')} · {fits} {fits === 1 ? 'customer' : 'customers'}</dd></div>
            <div><dt>Invitation defaults</dt><dd>Link {f.terms.inviteDays} {f.terms.inviteDays === 1 ? 'day' : 'days'} · allowance {f.terms.allowDays} days</dd></div></dl>}
          {started && <ol className="phases">{phases.map(p => <li key={p.id} className={p.state}><span className="ico">{p.state === 'done' ? <Icon name="check" size={16} /> : p.state === 'failed' ? <Icon name="alert" size={16} /> : p.state === 'doing' ? <i className="spin" /> : null}</span><span>{p.label}{p.error && <small role="alert">{p.error}</small>}</span></li>)}</ol>}
          {finished && <ol className="next"><li><b>Invite an expert</b><small>On the Experts tab, create a private link. They publish a service and you approve it.</small></li><li><b>Add it to your product</b><small>On the Product tab, create a key so your app can offer sponsored help the moment a customer is stuck.</small></li><li><b>Or invite customers directly</b><small>Under Recipients, create a funded invitation. Your defaults are ready.</small></li><li><b>Watch the outcomes</b><small>See what each problem cost and whether it was resolved, on the Outcomes tab.</small></li></ol>}
          {failed && <ErrorPanel message={failed.error ?? 'A step did not complete.'} retry={() => void activate()} />}
        </section>}

        <footer className="wz-foot">
          {step > 0 && !started && <Button tone="line" onClick={() => setStep(step - 1)}>Back</Button>}<span className="grow" />
          {step < 2 && <Button tone="primary" disabled={!stepOk[step]} busy={busy} onClick={() => void act(async () => {
            if (step === 0 && !communityId) { const c = await api<{id: string}>('/communities', 'POST', {name: f.sponsor.trim()}); await refresh(); made.current.community = c.id; setCommunityId(c.id); }
            setStep(step + 1);
          })}>Continue</Button>}
          {step === 2 && !started && <Button tone="primary" onClick={() => void activate()}>Open campaign</Button>}
          {finished && <Button tone="primary" onClick={() => { onClose(); go('/app/organizer'); }}>Go to campaign</Button>}
        </footer>
      </main>
      <aside className="wz-pass" aria-label="Customer preview"><span className="eyebrow">What your users see</span>
        <div className="pass"><span className="mark"><Mark size={30} /></span>
          <span className="eyebrow" style={{color: 'inherit', opacity: .75}}>Sponsored by {community?.name || f.sponsor || 'you'}</span>
          <span className="display" style={{fontSize: '2.2rem'}}>{per > 0n ? show(f.terms.limit) : 'Your allowance'}</span>
          <p>{f.milestone || 'to get unstuck'}</p>
          <small style={{opacity: .75}}>Allowance lasts {f.terms.allowDays} days</small></div>
        <ul className="pv-list"></ul>
      </aside>
    </div>
  </div>;
}
