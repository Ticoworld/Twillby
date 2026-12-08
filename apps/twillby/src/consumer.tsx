import React,{lazy,Suspense,useEffect,useState} from 'react';
import {api} from './api.js';
import {formatShannons as money,ckbToShannons} from './money.js';
import {invitationCode,programmePath} from './consumer-routes.js';
import {activityStatus,consumerData,kinds,sponsorship,type ConsumerData,type Offer,type ProgrammeView,type Activity} from './consumer-data.js';
import BrowserAccountPanel from './browser-account-panel.js';
import {TaskWorkspace,type MemberReward,type CommunityTask} from './tasks.js';
import ProgrammeBudget from './programme-budget.js';
import TreasuryEnrollmentPanel from './treasury-enrollment-panel.js';
import './consumer.css';

const Commerce=lazy(()=>import('./commerce-workspace.js'));
const Agreement=lazy(()=>import('./commerce-workspace.js').then(m=>({default:m.AgreementPanel})));
const destinations=[['Home','/app','home'],['Explore','/app/explore','search'],['Communities','/app/communities','people'],['Wallet','/app/wallet','wallet']];
const symbols:Record<string,string>={home:'M3 10l9-7 9 7v10H3z M9 20v-6h6v6',search:'M21 21l-5-5 M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',people:'M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2 M18 13a5 5 0 0 1 3 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 3a4 4 0 0 1 0 8',wallet:'M4 6h15v14H4z M4 6l12-3v3 M19 11h-7v4h7'};

const base=(view:ProgrammeView)=>programmePath(view.community.id,view.programme.id);
const service=(view:ProgrammeView,id:string)=>base(view)+'/services/'+id;
const receipt=(view:ProgrammeView,id:string)=>base(view)+'/activity/'+id;
const opportunity=(view:ProgrammeView,id:string)=>base(view)+'/opportunities/'+id;
type Run=(operation:()=>Promise<void>)=>Promise<void>;
type Member={id:string;display_name:string};

function Icon({name}:{name:string}) {
  return <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={symbols[name]}/></svg>;
}

const workshopArtwork:Record<string,string>={
  'Turn an idea into a workshop':'workshop-agenda',
  'Feedback on your workshop outline':'workshop-feedback',
  'The 45-minute workshop planning kit':'workshop-kit',
};

function OfferArtwork({title}:{title:string}) {
  const asset=workshopArtwork[title];
  return asset?<img className="c-offer-art" src={'/icons/'+asset+'.svg'} alt="" loading="lazy" width="240" height="138"/>:null;
}

function Landing({onAuth,path}:{onAuth:(m:Member)=>void;path:string}) {
  const [signIn,setSignIn]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<{name:string;offers:{title:string;brief:string;kind:Offer['kind'];amount:string;unitSeconds:number}[]}>();
  useEffect(()=>{void api<typeof preview>('/preview').then(setPreview).catch(()=>{});},[]);
  async function authenticate(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await api(signIn?'/auth/sign-in/email':'/auth/sign-up/email','POST',credentials);
      onAuth(await api<Member>('/me'));
    } catch(err) {setError((err as Error).message);}
    finally {setBusy(false);}
  }
  return <main className="c-landing">
    <header><a className="c-brand" href="/">twillby<span>.</span></a><a href="#entry" onClick={()=>setSignIn(true)}>Sign in</a></header>
    <div className="c-landing-grid">
      <section className="c-pitch">
        <h1>Give your community its own economy.</h1>
        <p>Fund useful work, sponsor access to services, and let members earn and spend across communities.</p>
        <div className="c-pitch-links"><a className="c-button" href="#entry">Get started</a>{preview&&<a href="#preview">Explore the preview</a>}<span>Pudge testnet</span></div>
        <dl><div><dt>Organizers</dt><dd>Fund work and sponsor access for your members.</dd></div><div><dt>Members</dt><dd>Find useful help and choose work you want to do.</dd></div><div><dt>Providers</dt><dd>Offer your time, feedback or digital resources.</dd></div></dl>
      </section>
      <form id="entry" className="c-panel c-form" onSubmit={authenticate}>
        <h2>{signIn?'Welcome back':path.includes('/join/')?'Create an account to join':'Create your account'}</h2>
        {!signIn&&<label>Your name<input name="name" autoComplete="name" required/></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required/></label>
        <label>Password<input name="password" type="password" autoComplete={signIn?'current-password':'new-password'} minLength={12} maxLength={200} required/></label>
        <button className="c-button" disabled={busy}>{busy?'Please wait…':signIn?'Sign in':'Create account'}</button>
        <button type="button" className="c-text" onClick={()=>{setSignIn(!signIn);setError('');}}>{signIn?'Create an account':'Already have an account? Sign in'}</button>
        {error&&<p role="alert">{error}</p>}
      </form>
    </div>
    {preview&&preview.offers.length>0&&<section id="preview" className="c-public-preview" aria-label="Public programme preview">
      <h2>{preview.name}</h2><p>Preview the programme offerings. Sign in and join the community to request a service.</p>
      <div className="c-cards">{preview.offers.map(offer=><article className="c-offer" key={offer.kind+'-'+offer.title}>
        <OfferArtwork title={offer.title}/>
        <div className="c-offer-body"><div className="c-meta">{kinds[offer.kind]}</div><h3>{offer.title}</h3><p>{offer.brief}</p>
        <footer><strong>{money(offer.amount)}{offer.kind==='session'&&<small> / {offer.unitSeconds}s</small>}</strong><a href="#entry">Sign in to join </a></footer></div>
      </article>)}</div>
    </section>}
  </main>;
}

function OfferCard({view,offer,data}:{view:ProgrammeView;offer:Offer;data:ConsumerData}) {
  return <article className="c-offer">
    <OfferArtwork title={offer.title}/>
    <div className="c-offer-body">
      <div className="c-meta"><span>{kinds[offer.kind]}</span>{offer.available===false?<span>Unavailable</span>:sponsorship(data.access,offer,data.status.maxFeeShannons)?<span>Sponsored</span>:null}</div>
      <h3>{offer.title}</h3><p>{offer.brief}</p>
      <div className="c-host"><span className="c-avatar" aria-hidden="true">{offer.host?.slice(0,1).toUpperCase()}</span>{offer.host}</div>
      <footer><strong>{money(offer.rate_shannons)}{offer.kind==='session'&&<small> / {offer.unit_seconds}s</small>}</strong><a href={service(view,offer.id)}>View {offer.kind}</a></footer>
    </div>
  </article>;
}

function ActivityList({items,title='Your activity'}:{items:{view:ProgrammeView;item:Activity}[];title?:string}) {
  return <section className="c-section"><h2>{title}</h2>
    {items.length?<ul className="c-list">{items.map(({view,item})=><li key={item.id}><a href={receipt(view,item.id)}><div><b>{item.title}</b><small>{activityStatus(item.state)} · {item.funding==='personal'?'Personal funds':'Community funded'}</small></div><span>{money(item.spent_shannons)} </span></a></li>)}</ul>:<p className="c-empty">Your sessions, reviews and purchases will appear here.</p>}
  </section>;
}

function Catalog({views,data,searchable=false}:{views:ProgrammeView[];data:ConsumerData;searchable?:boolean}) {
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState<keyof typeof kinds|'all'>('all');
  const needle=search.trim().toLowerCase();
  const matches=(...values:string[])=>values.some(value=>value?.toLowerCase().includes(needle));
  const offers=views.flatMap(view=>view.offers.filter(o=>o.state==='published'&&(filter==='all'||filter===o.kind)&&matches(o.title,o.brief,o.host,view.community.name)).map(offer=>({view,offer})));
  const tasks=views.flatMap(view=>view.tasks.filter(t=>(filter==='all'||filter==='task')&&(t.state==='published'||t.my_submission_state)&&matches(t.title,t.description,view.community.name)).map(task=>({view,task})));
  return <section className="c-section">
    {searchable&&<div className="c-filters"><label><Icon name="search"/><input aria-label="Search services and opportunities" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search services, people and opportunities"/></label><div aria-label="Filter by type" className="c-pills">{(['all','session','review','resource','task'] as const).map(kind=><button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>{kind==='all'?'All':kinds[kind]}</button>)}</div></div>}
    {offers.length>0&&<><h2>Services and resources</h2><div className="c-cards">{offers.map(({view,offer})=><OfferCard key={offer.id} {...{view,offer,data}}/>)}</div></>}
    {tasks.length>0&&<><h2>Ways to earn</h2><ul className="c-list">{tasks.map(({view,task})=><li key={task.id}><a href={opportunity(view,task.id)}><div><b>{task.title}</b><small>{task.my_submission_state?'View submission':'Open opportunity'}</small></div><span>{money(task.reward_each)} </span></a></li>)}</ul></>}
    {!offers.length&&!tasks.length&&<p className="c-empty">{searchable&&(needle||filter!=='all')?'No matches. Try another search or filter.':'No published activities here yet. You can join a community with an invitation.'}</p>}
  </section>;
}

function Checkout({view,offer,data,member,run,go}:{view:ProgrammeView;offer:Offer;data:ConsumerData;member:Member;run:Run;go:(path:string)=>void}) {
  const sponsored=sponsorship(data.access,offer,data.status.maxFeeShannons);
  const charge=BigInt(offer.rate_shannons)+BigInt(data.status.maxFeeShannons);
  const existing=view.activity.find(a=>a.offer_id===offer.id&&a.member_id===member.id&&['authorized','active','stopping'].includes(a.state));
  const [funding,setFunding]=useState(sponsored?'sponsored':'personal');
  const [units,setUnits]=useState(1);
  const [busy,setBusy]=useState(false);
  const cap=String(charge*BigInt(units));
  function rememberPlannerCheckout(agreementId:string){
    const challenge=new URLSearchParams(location.search).get('planner');
    if(challenge&&/^[A-Za-z0-9_-]{43}$/.test(challenge))sessionStorage.setItem('twillby:planner:'+agreementId,challenge);
  }
  const coveringSponsor=data.access.some(g=>g.offer_id===offer.id&&BigInt(g.spending_limit)-BigInt(g.spent)-BigInt(g.reserved)>=BigInt(cap));
  async function authorize(event:React.FormEvent) {
    event.preventDefault();
    if(busy||(funding==='sponsored'?!coveringSponsor:!data.personalReady))return;
    setBusy(true);
    try {await run(async()=>{
      const key='twillby:commerce-authorization:'+offer.id+':'+member.id;
      let saved=JSON.parse(localStorage.getItem(key)||'null');
      if(saved&&view.activity.some(a=>a.idempotency_key===saved.key&&['finished','failed'].includes(a.state)))saved=null;
      if(saved&&(saved.cap!==cap||saved.funding!==funding))throw Error('Check the earlier authorization before changing the funding or limit.');
      if(!saved){saved={key:crypto.randomUUID(),cap,funding};localStorage.setItem(key,JSON.stringify(saved));}
      const agreement=await api<{id:string}>('/commerce/agreements','POST',{offerId:offer.id,...saved,confirm:true});
      rememberPlannerCheckout(agreement.id);
      go(receipt(view,agreement.id));
      if(offer.kind==='resource'&&funding==='sponsored'){
        await api('/commerce/agreements/'+agreement.id+'/start','POST',{});
      }
    });} finally {setBusy(false);}
  }
  return <div className="c-detail">
    <article className="c-panel"><OfferArtwork title={offer.title}/><p className="c-meta">{kinds[offer.kind]} · {view.community.name}</p><h1>{offer.title}</h1><p className="c-description">{offer.brief}</p><p className="c-host"><span className="c-avatar">{offer.host.slice(0,1)}</span>{offer.host}</p>
      {offer.kind==='session'&&<p>You can stop future charges at any time. Twillby checks payments already committed.</p>}
      {offer.kind==='review'&&<p>The review window is {offer.review_seconds} seconds after funds are held. {offer.outcome_authority==='requester'?'You decide whether to accept the result.':offer.outcome_authority==='organizer'?'The organizer decides whether to accept the result.':'The published checklist determines acceptance.'}</p>}
      {offer.requirements?.length>0&&<details><summary>What is included</summary><ul>{offer.requirements.map((line,i)=><li key={i}>{line}</li>)}</ul></details>}
    </article>
    <section className="c-panel">
      <h2>{money(offer.rate_shannons)}{offer.kind==='session'&&<small> per {offer.unit_seconds} seconds</small>}</h2>
      {existing?<a className="c-button" href={receipt(view,existing.id)} onClick={()=>rememberPlannerCheckout(existing.id)}>Continue {offer.kind}</a>:offer.available===false?<p role="status">{offer.availabilityReason??'This service is unavailable.'}</p>:offer.host_id===member.id?<p>This is your published offer.</p>:sponsored||data.personalReady?<form className="c-form" onSubmit={authorize}>
        <label>Pay with<select value={funding} onChange={e=>setFunding(e.target.value)}><option value="sponsored" disabled={!sponsored}>Community sponsorship</option><option value="personal" disabled={!data.personalReady}>My wallet</option></select></label>
        {offer.kind==='session'&&<label>Session limit<select value={units} onChange={e=>setUnits(Number(e.target.value))}>{Array.from({length:offer.max_units},(_,i)=><option value={i+1} key={i}>{i+1} · {(i+1)*offer.unit_seconds}s</option>)}</select></label>}
        <p>Total limit with fees <strong>{money(cap)}</strong></p>
        {funding==='sponsored'&&!coveringSponsor&&<p role="status">Choose a shorter session to fit your sponsorship.</p>}
        <button className="c-button" disabled={busy||funding==='sponsored'&&!coveringSponsor}>{busy?'Checking authorization…':offer.kind==='resource'&&funding==='sponsored'?'Get resource':'Continue to '+offer.kind}</button>
      </form>:<><p>Use a connected wallet or ask your organizer for sponsorship.</p><a href="/app/wallet">Open wallet</a></>}
    </section>
  </div>;
}

function Contribution({task,member,view,run,refresh}:{task:CommunityTask;member:Member;view:ProgrammeView;run:Run;refresh:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false);
  const active=task.state==='published'&&(!task.closes_at||Date.parse(task.closes_at)>Date.now())&&task.approved_awards<task.max_awards;
  return <article className="c-panel c-readable"><p className="c-meta">Funded contribution · {view.community.name}</p><h1>{task.title}</h1><p className="c-description">{task.description}</p><strong>{money(task.reward_each)} per approved contribution</strong>
    {task.my_submission_state?<p role="status">{task.my_reward_state==='paid'?'Reward received':task.my_reward_state==='approved_unpaid'?'Approved · awaiting payout':task.my_submission_state==='submitted'?'Submitted · awaiting review':task.my_submission_state==='rejected'?'Contribution not accepted':'Submission recorded'}</p>:active&&view.community.role==='member'?<form className="c-form" onSubmit={event=>{
      event.preventDefault();
      if(busy)return;
      const contribution=String(new FormData(event.currentTarget).get('work'));
      const key='twillby:submission:'+task.id+':'+member.id;
      const idempotencyKey=localStorage.getItem(key)??crypto.randomUUID();
      localStorage.setItem(key,idempotencyKey);
      setBusy(true);
      void run(async()=>{await api('/tasks/'+task.id+'/submissions','POST',{idempotencyKey,contribution});await refresh();}).finally(()=>setBusy(false));
    }}><label>Your contribution<textarea name="work" required minLength={20} maxLength={10000} rows={7}/></label><button className="c-button" disabled={busy}>{busy?'Submitting…':'Submit contribution'}</button></form>:<p>This opportunity is unavailable for new submissions.</p>}
  </article>;
}


type Summary={rewardPayoutEnabled?:boolean;accounts:{state:string;network:string;observedLocalShannons?:string;verifiedAt?:string;closure?:{returnedShannons:string}}[];rewards:Record<string,string>};
function Wallet({run,activity}:{run:Run;activity:{view:ProgrammeView;item:Activity}[]}) {
  const [summary,setSummary]=useState<Summary>();
  const [rewards,setRewards]=useState<MemberReward[]>([]);
  const [error,setError]=useState('');
  async function load(){
    const [account,earned]=await Promise.all([api<Summary>('/member/account'),api<MemberReward[]>('/member/rewards')]);
    setSummary(account);setRewards(earned);setError('');
  }
  useEffect(()=>{void load().catch(()=>setError('Could not load your wallet.'));},[]);
  const current=summary?.accounts.find(a=>a.state==='ready'&&a.network==='pudge-testnet');
  const pendingRewards=summary?BigInt(summary.rewards.payout_pending_shannons)+BigInt(summary.rewards.needs_reconciliation_shannons):0n;
  return <><PageHeading title="Wallet" />{error&&<p role="alert">{error}</p>}
    <div className="c-wallet-grid c-wallet-amounts"><section className="c-panel"><h2>Personal funds</h2><strong className="c-balance">{current?.observedLocalShannons!=null?money(current.observedLocalShannons):'Balance unavailable'}</strong>
      {current?.verifiedAt&&<p>Verified {new Date(current.verifiedAt).toLocaleString()}</p>}
      {current&&<button type="button" className="c-text" onClick={()=>void run(async()=>{await api('/member/account/refresh','POST',{});await load();})}>Refresh balance</button>}</section>
      <section className="c-panel"><h2>Approved, unpaid</h2><strong className="c-balance">{summary?money(summary.rewards.approved_unpaid_shannons):'—'}</strong><p>Available to spend after payout.</p>{pendingRewards>0n&&<p>Payments being checked <strong>{money(String(pendingRewards))}</strong></p>}</section></div>
    <BrowserAccountPanel onChange={load}/>
    <section className="c-section"><h2>Earnings and withdrawals</h2>
    {rewards.length>0?<ul className="c-list">{rewards.map(reward=><li key={reward.id}><div className="c-list-static"><div><b>{reward.title}</b><small>{{paid:'Received',approved_unpaid:'Approved · awaiting payment',payout_pending:'Payment pending',ambiguous:'Checking payment'}[reward.state]??reward.state}</small></div><span>{money(reward.amount_shannons)}</span></div>
      {reward.state==='approved_unpaid'&&summary?.rewardPayoutEnabled&&<details className="c-reward-actions"><summary>Receive reward</summary><p>Create a receiving invoice for {money(reward.amount_shannons)} in your independent wallet.</p>
        <form className="c-form" onSubmit={event=>{
          event.preventDefault();
          const invoice=String(new FormData(event.currentTarget).get('invoice')).trim();
          void run(async()=>{
            const key='twillby:reward-payout:'+reward.id;
            const previous=localStorage.getItem(key);
            const request=previous?JSON.parse(previous):{invoice,idempotencyKey:crypto.randomUUID()};
            if(request.invoice!==invoice)throw Error('Check the existing payout before using a different invoice.');
            localStorage.setItem(key,JSON.stringify(request));
            await api('/member/account/refresh','POST',{});
            await api('/member/rewards/'+reward.id+'/payout','POST',request);
            await load();
          });
        }}><label>Receiving invoice<textarea name="invoice" maxLength={10000} required/></label><button className="c-button">Request payout</button></form>
      </details>}
      {reward.payout_attempt_id&&['payout_pending','ambiguous'].includes(reward.state)&&<div className="c-reward-actions"><button className="c-text" onClick={()=>void run(async()=>{
        const result=await api<{state:string}>('/member/reward-payouts/'+reward.payout_attempt_id+'/reconcile','POST',{});
        if(['failed','settled'].includes(result.state))localStorage.removeItem('twillby:reward-payout:'+reward.id);
        await load();
      })}>Check payment status</button></div>}
    </li>)}</ul>:<p className="c-empty">Your contribution rewards will appear here.</p>}
    {summary?.accounts.filter(a=>a.closure).map((account,i)=><p key={i}>Verified withdrawal · {money(account.closure!.returnedShannons)}</p>)}</section>
    <ActivityList items={activity.filter(a=>a.item.funding==='personal')} title="Personal purchases"/>
    <ActivityList items={activity.filter(a=>a.item.funding==='sponsored')} title="Community-funded activity"/>
  </>;
}

function PageHeading({title,subtitle}:{title:string;subtitle?:string}) {
  return <div className="c-heading"><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>;
}
function Workspaces({data,member,kind,run,refresh,notify}:{data:ConsumerData;member:Member;kind:'organizer'|'provider';run:Run;refresh:()=>Promise<void>;notify:(s:string)=>void}) {
  const views=data.programmes.filter(view=>kind==='provider'||view.community.role==='organizer');
  const [selection,setSelection]=useState('');
  const [invitation,setInvitation]=useState<{programme:string;url:string}>();
  const [people,setPeople]=useState<{id:string;display_name:string}[]>([]);
  const [memberError,setMemberError]=useState(false);
  const view=views.find(item=>item.programme.id===selection)??views[0];
  const organizers=data.communities.filter(c=>c.role==='organizer');
  const organizerCommunity=kind==='organizer'?view?.community.id:undefined;
  useEffect(()=>{
    let current=true;
    setPeople([]);setMemberError(false);
    if(organizerCommunity)void api<typeof people>('/communities/'+organizerCommunity+'/members')
      .then(rows=>{if(current)setPeople(rows);}).catch(()=>{if(current)setMemberError(true);});
    return ()=>{current=false;};
  },[organizerCommunity]);
  const props=view&&{programmeId:view.programme.id,memberId:member.id,role:view.community.role,members:[],run,refresh};
  return <><PageHeading title={kind==='organizer'?'Organizer workspace':'Provider workspace'} subtitle={kind==='organizer'?'Manage funding and contributions for your communities.':'Publish services and manage incoming requests.'}/>
    {kind==='organizer'&&<div className="c-wallet-grid">{organizers.map(c=><TreasuryEnrollmentPanel key={c.id} communityId={c.id} run={run} refresh={refresh}/>)}</div>}
    {view&&props?<><label className="c-programme-select">Programme<select value={view.programme.id} onChange={e=>setSelection(e.target.value)}>{views.map(v=><option value={v.programme.id} key={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label>
    {kind==='organizer'?<>
      <section className="c-panel">
        <h2>{view.programme.name}</h2>
        {view.programme.status==='draft'&&<button className="c-button" onClick={()=>void run(async()=>{
          await api('/programmes/'+view.programme.id+'/publish','POST',{});await refresh();
        })}>Publish programme</button>}
        {view.programme.status==='published'&&<button className="c-button" onClick={()=>void run(async()=>{
          const {token}=await api<{token:string}>('/programmes/'+view.programme.id+'/invitations','POST',{});
          setInvitation({programme:view.programme.id,url:new URL('/app/join/'+token,location.origin).href});
        })}>Create invitation link</button>}
        {invitation?.programme===view.programme.id&&<label>Invitation link<input readOnly value={invitation.url} onFocus={event=>event.currentTarget.select()}/></label>}
      </section>
      <ProgrammeBudget key={view.programme.id} id={view.programme.id}/>
      <section className="c-panel">
        <h2>Service access</h2>
        {view.offers.filter(o=>o.state==='draft').map(o=><div className="c-member-action" key={o.id}>
          <span>{o.title}</span>
          <button className="c-text" onClick={()=>void run(async()=>{
            await api('/commerce/offers/'+o.id+'/publish','POST',{});await refresh();
          })}>Publish offer</button>
        </div>)}
        {memberError?<p role="alert">Could not load members.</p>:people.length>0&&view.offers.some(o=>o.state==='published')&&
          <form className="c-form" key={view.programme.id} onSubmit={event=>{
            event.preventDefault();
            const fields=new FormData(event.currentTarget);
            void run(async()=>{
              await api('/commerce/offers/'+fields.get('offer')+'/sponsorships','POST',{
                memberId:fields.get('member'),limit:ckbToShannons(String(fields.get('limit'))),
                expiresAt:new Date(Date.now()+86400000).toISOString(),
              });
              notify('Sponsorship granted for 24 hours.');
            });
          }}>
            <label>Service<select name="offer">{view.offers.filter(o=>o.state==='published').map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
            <label>Member<select name="member">{people.map(person=><option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
            <label>24-hour limit (CKB)<input name="limit" inputMode="decimal" required/></label>
            <button className="c-button">Grant sponsorship</button>
          </form>}
      </section>
      <TaskWorkspace key={view.programme.id} {...props} paymentReady={view.programme.status==='published'} tasks={view.tasks} rewards={[]} notify={notify}/>
    </>:<Suspense fallback={<p role="status">Opening provider tools…</p>}><Commerce key={view.programme.id} {...props} providerWorkspace/></Suspense>}</>:<p className="c-empty">Join or create a community to open its programme workspace.</p>}
  </>;
}

export default function Consumer() {
  const [member,setMember]=useState<Member|null>();
  const [data,setData]=useState<ConsumerData>();
  const [path,setPath]=useState(location.pathname.replace(/\/$/,'')||'/');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [invite,setInvite]=useState('');
  const [loading,setLoading]=useState(false);
  function go(next:string) {
    history.pushState(null,'',next);
    setPath(next);setNotice('');window.scrollTo(0,0);
  }
  useEffect(()=>{
    const pop=()=>{setPath(location.pathname.replace(/\/$/,'')||'/');setNotice('');};
    const follow=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const link=(event.target as Element).closest<HTMLAnchorElement>('a[href^="/app"]');
      if(!link||link.target||link.hasAttribute('download'))return;
      event.preventDefault();go(new URL(link.href).pathname);
    };
    document.addEventListener('click',follow);window.addEventListener('popstate',pop);
    api<Member>('/me').then(setMember).catch(()=>setMember(null));
    return ()=>{document.removeEventListener('click',follow);window.removeEventListener('popstate',pop);};
  },[]);
  async function refresh(){
    setLoading(true);
    try{setData(await consumerData());setError('');}
    catch(err){setError((err as Error).message);}
    finally{setLoading(false);}
  }
  useEffect(()=>{if(member)void refresh();else setData(undefined);},[member?.id]);
  const run:Run=async operation=>{setNotice('');try{await operation();}catch(err){setNotice((err as Error).message);}};
  async function join(code:string){
    const token=code.trim().split('/').filter(Boolean).at(-1)??'';
    if(!invitationCode.test(token))throw Error('Enter a valid invitation code or link.');
    const joined=await api<{communityId:string;programmeId:string}>('/invitations/'+token+'/join','POST',{});
    await refresh();go(programmePath(joined.communityId,joined.programmeId));
  }
  if(member===undefined)return <p role="status" className="c-loading">Opening Twillby…</p>;
  if(!member)return <Landing path={path} onAuth={m=>{setMember(m);if(path==='/')go('/app');}}/>;
  const [, ,page,communityId,,programmeId,detail,detailId]=path.split('/');
  const selected=data?.communities.find(c=>c.id===communityId);
  const view=data?.programmes.find(v=>v.community.id===communityId&&v.programme.id===programmeId);
  const visible=data?.programmes.filter(v=>v.programme.status==='published')??[];
  const activity=(data?.programmes??[]).flatMap(v=>v.activity.filter(item=>item.member_id===member.id).map(item=>({view:v,item}))).sort((a,b)=>Date.parse(b.item.created_at)-Date.parse(a.item.created_at));
  const offer=view?.offers.find(o=>o.id===detailId&&o.state==='published');
  const task=view?.tasks.find(t=>t.id===detailId&&t.state!=='draft');
  const active=page==='wallet'||page==='explore'||page==='communities'?page:'home';
  const nav=<nav aria-label="Main navigation">{destinations.map(([label,url,icon])=><a key={url} href={url} aria-current={active===icon||(page==='explore'&&icon==='search')||(page==='communities'&&icon==='people')?'page':undefined}><Icon name={icon}/><span>{label}</span></a>)}</nav>;
  let content:React.ReactNode;
  if(!data)content=error?<><p role="alert">{error}</p><button className="c-button" onClick={()=>void refresh()}>Try again</button></>:<p role="status">Loading your communities and activities…</p>;
  else if(page==='wallet')content=<Wallet run={run} activity={activity}/>;
  else if(page==='explore')content=<><PageHeading title="Explore" /><Catalog views={visible} data={data} searchable/></>;
  else if(page==='organizer'||page==='provider')content=<Workspaces key={page} kind={page} {...{data,member,run,refresh}} notify={setNotice}/>;
  else if(page==='join')content=<section className="c-panel c-readable"><PageHeading title="Join a community" subtitle="Accept the invitation to open its programme."/><button className="c-button" disabled={loading} onClick={()=>void run(()=>join(communityId))}>Accept invitation</button></section>;
  else if(page==='communities'){
    const scoped=visible.filter(v=>v.community.id===communityId&&(!programmeId||v.programme.id===programmeId));
    if(!communityId)content=<><PageHeading title="Your communities"/><div className="c-community-list">{data.communities.map(c=><a className="c-panel" href={'/app/communities/'+c.id} key={c.id}><span className="c-community-icon">{c.name.slice(0,1)}</span><strong>{c.name}</strong></a>)}</div><div className="c-wallet-grid"><form className="c-panel c-form" onSubmit={e=>{e.preventDefault();void run(()=>join(invite));}}><h2>Join by invitation</h2><label>Invitation link or code<input value={invite} onChange={e=>setInvite(e.target.value)} required/></label><button className="c-button">Join community</button></form><form className="c-panel c-form" onSubmit={e=>{
      e.preventDefault();const name=new FormData(e.currentTarget).get('name');
      void run(async()=>{const c=await api<{id:string}>('/communities','POST',{name});await refresh();go('/app/communities/'+c.id);});
    }}><h2>Create a community</h2><label>Community name<input name="name" required/></label><button className="c-button">Create community</button></form></div></>;
    else if(!selected||programmeId&&!view)content=<PageHeading title="Community or programme unavailable" subtitle="This link may require a community invitation."/>;
    else if(view&&detail==='services'&&offer)content=<Checkout key={offer.id} {...{offer,view,member,data,run,go}}/>;
    else if(view&&detail==='opportunities'&&task)content=<Contribution key={task.id} {...{task,view,member,run,refresh}}/>;
    else if(view&&detail==='activity')content=<Suspense fallback={<p role="status">Opening service activity…</p>}><Agreement key={detailId} stopOnLeave id={detailId} programmeId={view.programme.id} memberId={member.id} role={view.community.role} members={[]} run={run} refresh={refresh} onChange={refresh}/></Suspense>;
    else if(detail)content=<PageHeading title="This activity is unavailable"/>;
    else content=<><PageHeading title={view?.programme.name??selected.name} />{!view&&scoped.length>1&&<div className="c-pills">{scoped.map(v=><a key={v.programme.id} href={base(v)}>{v.programme.name}</a>)}</div>}<Catalog views={scoped} data={data}/></>;
  }else content=<><PageHeading title={'Welcome, '+member.display_name.split(' ')[0]} /><Catalog views={visible} data={data}/><section className="c-section"><h2>Your communities</h2><div className="c-community-list">{data.communities.map(c=><a className="c-panel" href={'/app/communities/'+c.id} key={c.id}><span className="c-community-icon">{c.name.slice(0,1)}</span><strong>{c.name}</strong></a>)}</div>{!data.communities.length&&<a href="/app/communities">Join or create a community</a>}</section><ActivityList items={activity.slice(0,6)}/></>;
  return <div className="c-shell"><aside><a className="c-brand" href="/app">twillby<span>.</span></a>{nav}<div className="c-side-end"><a href="/app/organizer">Organizer workspace</a><a href="/app/provider">Provider workspace</a></div></aside>
    <main className="c-content"><header><a className="c-brand c-mobile-brand" href="/app">twillby<span>.</span></a><span>Pudge testnet</span><details className="c-profile"><summary><span className="c-avatar">{member.display_name.slice(0,1)}</span>{member.display_name}</summary><div><a href="/app/organizer">Organizer workspace</a><a href="/app/provider">Provider workspace</a><button className="c-text" onClick={()=>void run(async()=>{await api('/auth/sign-out','POST',{});setMember(null);go('/');})}>Sign out</button></div></details></header>
      {notice&&<p className="c-notice" role="alert">{notice}<button aria-label="Dismiss" onClick={()=>setNotice('')}>×</button></p>}{data&&error&&<p role="alert">{error} <button className="c-text" onClick={()=>void refresh()}>Retry</button></p>}
      <div className="c-main">{content}</div>
    </main><div className="c-mobile-nav">{nav}</div>
  </div>;
}
