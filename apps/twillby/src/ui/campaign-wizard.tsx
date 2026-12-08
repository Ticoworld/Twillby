import React, {useEffect, useMemo, useRef, useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import {Icon, Mark} from './art.js';
import {OBJECTIVES, savePlan} from './campaign.js';
import {Button, ErrorPanel, kindInfo, money, useApp, useAction, useFetch} from './core.js';
import {feature} from './features.js';
import {TreasuryPanel} from './panels.js';

const STEPS = ['Goal', 'Budget', 'Experts', 'Review'] as const;
type F = {sponsor: string; name: string; objective: string; milestone: string; budget: string; perPerson: string; days: number; offers: string[]};
type Phase = {id: 'programme' | 'experts' | 'publish' | 'invite'; label: string; state: 'todo' | 'doing' | 'done' | 'failed'; error?: string};
const PHASES: Phase[] = [{id: 'programme', label: 'Reserve the budget', state: 'todo'}, {id: 'experts', label: 'Approve experts', state: 'todo'}, {id: 'publish', label: 'Open the campaign', state: 'todo'}, {id: 'invite', label: 'Create the invitation', state: 'todo'}];
const num = (v: string) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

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
  const plan = feature('campaignPlan');
  const [step, setStep] = useState(0);
  const [f, setF] = useState<F>({sponsor: '', name: '', objective: '', milestone: '', budget: '', perPerson: '', days: 14, offers: []});
  const [communityId, setCommunityId] = useState(orgs[0]?.id ?? '');
  const [busy, act] = useAction(run);
  const set = (p: Partial<F>) => setF(v => ({...v, ...p}));
  const community = orgs.find(c => c.id === communityId);
  const treasuries = useFetch(() => communityId ? api<any[]>('/communities/' + communityId + '/treasuries') : Promise.resolve([]), [communityId]);
  const [treasuryId, setTreasuryId] = useState('');
  const tre = treasuries.value ?? [];
  useEffect(() => { if (!treasuryId && tre[0]) setTreasuryId(tre[0].treasury_id); }, [tre.length]);
  const offers = useMemo(() => d.programmes.filter(v => v.community.id === communityId).flatMap(v => v.offers.filter(o => !/test/i.test(o.title))), [d, communityId]);
  const uniqueOffers = offers.filter((o, i) => offers.findIndex(x => x.title === o.title && x.host_id === o.host_id) === i);

  const budget = num(f.budget), per = num(f.perPerson), fits = per > 0 ? Math.floor(budget / per) : 0;
  const stepOk = [
    (communityId || f.sponsor.trim().length > 1) && f.name.trim().length > 2 && f.objective.trim().length > 2,
    budget > 0 && (!plan || (per > 0 && per <= budget)) && tre.length > 0,
    true, true,
  ];

  // activation: resumable phase machine; programme id and token survive a failed step
  const [phases, setPhases] = useState<Phase[]>(PHASES);
  const [started, setStarted] = useState(false);
  const made = useRef<{community?: string; programme?: string; token?: string}>({});
  const [invite, setInvite] = useState('');
  const patch = (id: Phase['id'], p: Partial<Phase>) => setPhases(list => list.map(x => x.id === id ? {...x, ...p} : x));
  async function activate() {
    setStarted(true);
    const order = PHASES.map(p => p.id);
    for (const id of order) {
      if (phases.find(p => p.id === id)?.state === 'done' && id !== 'invite') continue;
      patch(id, {state: 'doing', error: undefined});
      try {
        if (id === 'programme' && !made.current.programme) {
          const cid = made.current.community ?? communityId;
          const created = await api<{id?: string}>('/communities/' + cid + '/programmes', 'POST', {treasuryId, name: f.name.trim(), allocation: ckbToShannons(f.budget)});
          await refresh();
          made.current.programme = created?.id ?? (await api<any[]>('/communities/' + cid + '/programmes')).find(p => p.name === f.name.trim())?.id;
          if (!made.current.programme) throw Error('The campaign was created but could not be found. Refresh and check Activation campaigns.');
        }
        if (id === 'experts') for (const oid of f.offers) { const o = d.programmes.flatMap(v => v.offers).find(x => x.id === oid); if (o?.state === 'draft') await api('/commerce/offers/' + oid + '/publish', 'POST', {}); }
        if (id === 'publish') await api('/programmes/' + made.current.programme + '/publish', 'POST', {});
        if (id === 'invite') { const {token} = await api<{token: string}>('/programmes/' + made.current.programme + '/invitations', 'POST', {}); made.current.token = token; setInvite(new URL('/app/join/' + token, location.origin).href); }
        patch(id, {state: 'done'});
      } catch (e) { patch(id, {state: 'failed', error: (e as Error).message}); return; }
    }
    if (plan && made.current.programme) savePlan(made.current.programme, {objective: f.objective, milestone: f.milestone, perPerson: f.perPerson, people: fits, days: f.days, approvedOffers: f.offers, createdAt: new Date().toISOString(), syncedToServer: false});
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
          <div className="field"><span>Activation goal</span><div className="chips" role="group" aria-label="Goal">{OBJECTIVES.map(([l]) => <button key={l} type="button" className={'chip' + (f.objective === l ? ' on' : '')} aria-pressed={f.objective === l} onClick={() => set({objective: l})}>{l}</button>)}</div>
            <input value={f.objective} onChange={e => set({objective: e.target.value})} placeholder="Or describe your own" maxLength={80} aria-label="Custom goal" /></div>
          {plan && <label className="field">How you will know it worked<input value={f.milestone} onChange={e => set({milestone: e.target.value})} placeholder="e.g. First successful API call in production" maxLength={120} /><small>A finished call is not activation. This is the milestone you count.</small></label>}
        </section>}

        {step === 1 && <section key="s1" className="wz-pane"><h1>Set the budget</h1>
          {treasuries.loading ? <div className="skel" style={{height: 90}} /> : tre.length === 0 ? <div className="panel col"><b>Connect funding first</b><small className="muted">A campaign draws on a verified treasury. Add one, then continue.</small><TreasuryPanel communityId={communityId} run={run} refresh={async () => { await refresh(); await treasuries.reload(); }} /></div> : <>
            <label className="field">Total budget<span className="unit"><input value={f.budget} onChange={e => set({budget: e.target.value})} inputMode="decimal" placeholder="0.5" autoFocus /><i>CKB</i></span><small>A spending limit. Each payment also checks real treasury capacity.</small></label>
            {plan && <><div className="two">
              <label className="field">Per person<span className="unit"><input value={f.perPerson} onChange={e => set({perPerson: e.target.value})} inputMode="decimal" placeholder="0.02" /><i>CKB</i></span></label>
              <label className="field">Expires after<select value={f.days} onChange={e => set({days: Number(e.target.value)})}>{[7, 14, 30, 60].map(n => <option key={n} value={n}>{n} days</option>)}</select></label></div>
              {per > budget && budget > 0 && <p className="notice bad" role="alert">One person's allowance is more than the whole budget.</p>}
              {per > 0 && budget >= per && <p className="fits"><b>{fits}</b> {fits === 1 ? 'person' : 'people'} can be fully covered. Unspent budget stays with you.</p>}</>}
            {tre.length > 1 && <label className="field">Funding treasury<select value={treasuryId} onChange={e => setTreasuryId(e.target.value)}>{tre.map(x => <option key={x.treasury_id} value={x.treasury_id}>{x.custody_description}</option>)}</select></label>}
          </>}
        </section>}

        {step === 2 && <section key="s2" className="wz-pane"><h1>Who can help?</h1>
          {uniqueOffers.length === 0 ? <div className="stub-empty"><Icon name="people" size={22} fill={false} /><span><b>No experts yet</b><br /><small>Experts publish their services from the Expert workspace. You approve them here, any time.</small></span></div> :
            <div className="picks">{uniqueOffers.map(o => { const on = f.offers.includes(o.id); return <label key={o.id} className={'pick' + (on ? ' on' : '')}><input type="checkbox" checked={on} onChange={() => set({offers: on ? f.offers.filter(x => x !== o.id) : [...f.offers, o.id]})} />
              <span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.host}</b><small>{o.title} · {money(o.rate_shannons)}{o.kind === 'session' ? ` / ${o.unit_seconds}s` : ''}</small></span><span className="status wait">{o.state === 'draft' ? 'Awaiting approval' : 'Live'}</span></label>; })}</div>}
          <p className="small muted">You can approve more experts later.</p>
        </section>}

        {step === 3 && <section key="s3" className="wz-pane"><h1>{finished ? 'Your campaign is live' : 'Review and open'}</h1>
          {!started && <dl className="sum">
            <div><dt>Campaign</dt><dd>{f.name || '—'}</dd></div><div><dt>Goal</dt><dd>{f.objective || '—'}</dd></div>
            <div><dt>Budget</dt><dd className="num">{money(ckbToShannons(f.budget || '0'))}</dd></div>
            {plan && <><div><dt>Per person</dt><dd className="num">{money(ckbToShannons(f.perPerson || '0'))} · {fits} people · {f.days} days</dd></div></>}
            <div><dt>Experts</dt><dd>{f.offers.length ? f.offers.length + ' approved' : 'Added later'}</dd></div></dl>}
          {started && <ol className="phases">{phases.map(p => <li key={p.id} className={p.state}><span className="ico">{p.state === 'done' ? <Icon name="check" size={16} /> : p.state === 'failed' ? <Icon name="alert" size={16} /> : p.state === 'doing' ? <i className="spin" /> : null}</span><span>{p.label}{p.error && <small role="alert">{p.error}</small>}</span></li>)}</ol>}
          {plan && !started && <p className="small muted">Allowance, expiry and goal are saved on this device until campaigns sync to the server.</p>}
          {finished && <div className="panel invite-out"><b>Invite your users</b><div className="row"><input className="input" readOnly value={invite} onFocus={e => e.currentTarget.select()} aria-label="Invitation link" /><Button tone="primary" small onClick={() => { void navigator.clipboard?.writeText(invite); toast('Link copied'); }}><Icon name="copy" size={16} fill={false} />Copy</Button></div>
            <small className="muted">Anyone with this link can claim sponsored access until it expires or you revoke it.</small></div>}
          {failed && <ErrorPanel message={failed.error ?? 'A step did not complete.'} retry={() => void activate()} />}
        </section>}

        <footer className="wz-foot">
          {step > 0 && !started && <Button tone="line" onClick={() => setStep(step - 1)}>Back</Button>}<span className="grow" />
          {step < 3 && <Button tone="primary" disabled={!stepOk[step]} busy={busy} onClick={() => void act(async () => {
            if (step === 0 && !communityId) { const c = await api<{id: string}>('/communities', 'POST', {name: f.sponsor.trim()}); await refresh(); made.current.community = c.id; setCommunityId(c.id); }
            setStep(step + 1);
          })}>Continue</Button>}
          {step === 3 && !started && <Button tone="primary" onClick={() => void activate()}>Open campaign</Button>}
          {finished && <Button tone="primary" onClick={() => { onClose(); go('/app/organizer'); }}>Go to campaign</Button>}
        </footer>
      </main>
      <aside className="wz-pass" aria-label="Recipient preview"><span className="eyebrow">What your users see</span>
        <div className="pass"><span className="mark"><Mark size={30} /></span>
          <span className="eyebrow" style={{color: 'inherit', opacity: .75}}>Sponsored by {community?.name || f.sponsor || 'you'}</span>
          <span className="display" style={{fontSize: '2.2rem'}}>{plan && per ? money(ckbToShannons(f.perPerson)) : budget ? money(ckbToShannons(f.budget)) : '0 CKB'}</span>
          <p>{f.objective || 'to get unstuck'}</p>
          {plan && <small style={{opacity: .75}}>Expires {f.days} days after they join</small>}</div>
        <ul className="pv-list">{f.offers.slice(0, 3).map(id => { const o = uniqueOffers.find(x => x.id === id); return o && <li key={id}><Icon name={kindInfo[o.kind].icon} size={16} fill={false} />{o.host}</li>; })}</ul>
      </aside>
    </div>
  </div>;
}
