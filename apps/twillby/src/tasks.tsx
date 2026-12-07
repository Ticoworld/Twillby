import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { formatShannons,ckbToShannons } from './money.js';
import './member-account.css';
import {externalWallet,externalWalletTokenKey} from './external-wallet-client.js';
export type CommunityTask = {
  id: string;
  title: string;
  description: string;
  reward_each: string;
  max_awards: number;
  approved_awards: number;
  state: string;
  closes_at: string | null;
  submission_count: string;
  my_submission_state: string | null;
  my_reward_state: string | null;
  my_reward_amount: string | null;
};
export type MemberReward = {
  id: string;
  title: string;
  amount_shannons: string;
  state: string;
  payout_attempt_id?: string;
  payout_attempt_state?: string;
};
type MemberAccountSummary = {
  rewardPayoutEnabled?: boolean;
  accounts: Array<{
    network: string;
    accountKind?: string;
    observedLocalShannons?: string;
    closure?: {returnedShannons:string;outputs:unknown[]};
    controlVerifiedAt?: string;
    state: 'provisioning' | 'ready' | 'suspended' | 'closed';
    inboundCapacityShannons: string;
    verifiedAt: string | null;
  }>;
  rewards: {
    settled_lifetime_shannons: string;
    approved_unpaid_shannons: string;
    payout_pending_shannons: string;
    needs_reconciliation_shannons: string;
  };
};
type Submission = {
  id: string;
  display_name: string;
  contribution: string;
  state: string;
  reward_state: string | null;
};
type TaskWorkspaceProps = {
  programmeId: string;
  role: string;
  paymentReady: boolean;
  tasks: CommunityTask[];
  rewards: MemberReward[];
  run: (operation: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
};
function formValues(event: React.FormEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
}
export function TaskWorkspace({ programmeId, role, paymentReady, tasks, rewards, run, refresh, notify }: TaskWorkspaceProps) {
  const [selectedTask, setSelectedTask] = useState('');
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [accountSummary, setAccountSummary] = useState<MemberAccountSummary | null>(null);
  const [exitChannels,setExitChannels]=useState<Array<{id:string;state:string;localShannons:string;pendingCount:number;closeTransactionHash:string|null}>>([]);
  const [exitReceipt,setExitReceipt]=useState<any>(null);
  const [challenge,setChallenge]=useState<{id:string;description:string;expires_at:string}|null>(null);
  const [accountSummaryUnavailable, setAccountSummaryUnavailable] = useState(false);
  useEffect(() => {
    if (role !== 'member') return;
    let active = true;
    api<MemberAccountSummary>('/member/account').then((summary) => {
      if (active) {setAccountSummary(summary);const closed=summary.accounts.find(account=>account.state==='closed'&&account.closure);if(closed)setExitReceipt(closed.closure);}
    }).catch(() => {
      if (active) setAccountSummaryUnavailable(true);
    });
    return () => { active = false; };
  }, [role]);
  async function loadSubmissions(taskId: string) {
    setSelectedTask(taskId);
    setSubmissions(await api<Submission[]>('/tasks/' + taskId + '/submissions'));
  }
  async function submitContribution(task: CommunityTask, contribution: string) {
    const keyName = 'twillby:task:' + task.id + ':submission';
    let idempotencyKey = localStorage.getItem(keyName);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      localStorage.setItem(keyName, idempotencyKey);
    }
    await api('/tasks/' + task.id + '/submissions', 'POST', { idempotencyKey, contribution });
    await refresh();
    notify('Contribution submitted for organizer review.');
  }
  async function reviewSubmission(submissionId: string, decision: 'approve' | 'reject') {
    await api('/task-submissions/' + submissionId + '/review', 'POST', { decision });
    if (selectedTask) await loadSubmissions(selectedTask);
    await refresh();
  }
  return (
    <div className="grid">
      <section className="card">
        <div className="cardhead">
          <h2>Community tasks</h2>
          <span>{tasks.length}</span>
        </div>
        <p>Published tasks reserve a defined reward budget. Approved rewards are member claims, not personal Fiber balances.</p>
        {tasks.length === 0 ? <p>No tasks are available yet.</p> : tasks.map((task) => (
          <article className="service task-card" key={task.id}>
            <span className="eyebrow">{task.state.toUpperCase()} · {task.approved_awards}/{task.max_awards} awards</span>
            <h3>{task.title}</h3>
            <p>{task.description}</p>
            <b>{formatShannons(task.reward_each)} per approved contribution</b>
            <p>{task.submission_count} submission{task.submission_count === '1' ? '' : 's'} · {task.my_submission_state ? 'Your submission: ' + task.my_submission_state : 'No submission yet'}</p>
            {task.my_reward_state && <p className="muted">Reward: {task.my_reward_state === 'approved_unpaid' ? 'approved, unpaid; not spendable' : task.my_reward_state}</p>}
            {role === 'member' && task.state === 'published' && !task.my_submission_state && (
              <form onSubmit={(event) => {
                const values = formValues(event);
                run(() => submitContribution(task, values.contribution));
              }}>
                <label>
                  Your contribution
                  <textarea name="contribution" minLength={20} maxLength={10000} rows={4} required placeholder="Describe what you completed and include the useful result." />
                </label>
                <button>Submit contribution</button>
              </form>
            )}
            {role === 'organizer' && task.state === 'draft' && (
              <div className="task-actions">
                <button disabled={!paymentReady} onClick={() => run(async () => {
                  await api('/tasks/' + task.id + '/publish', 'POST', {});
                  await refresh();
                })}>
                  {paymentReady ? 'Publish and reserve reward budget' : 'Treasury capacity required'}
                </button>
              </div>
            )}
            {role === 'organizer' && task.state === 'published' && (
              <div className="task-actions">
                <button className="secondary" onClick={() => run(() => loadSubmissions(task.id))}>Review submissions</button>
                <button className="secondary" onClick={() => run(async () => {
                  await api('/tasks/' + task.id + '/close', 'POST', {});
                  await refresh();
                })}>Close task</button>
              </div>
            )}
          </article>
        ))}
      </section>
      {role === 'organizer' && (
        <section className="card">
          <span className="eyebrow">ORGANIZER WORKSPACE</span>
          <h2>Create a funded task</h2>
          <p>Drafting does not reserve funds. Publishing checks current testnet treasury capacity and commits the maximum reward budget.</p>
          <form onSubmit={(event) => {
            const values = formValues(event);
            run(async () => {
              await api('/programmes/' + programmeId + '/tasks', 'POST', {
                title: values.title,
                description: values.description,
                rewardEach: ckbToShannons(values.rewardEach),
                maxAwards: Number(values.maxAwards),
                closesAt: values.closesAt || undefined,
              });
              await refresh();
              notify('Task draft created.');
            });
          }}>
            <label>Task title<input name="title" maxLength={120} required /></label>
            <label>Contribution brief<textarea name="description" maxLength={10000} rows={4} required /></label>
            <label>Reward per approved contribution (CKB)<input name="rewardEach" inputMode="decimal" placeholder="e.g. 0.5" required /></label>
            <label>Maximum awards<input name="maxAwards" type="number" min="1" max="1000" required /></label>
            <label>Submission deadline (optional)<input name="closesAt" type="datetime-local" /></label>
            <button>Create task draft</button>
          </form>
        </section>
      )}
      {role === 'organizer' && selectedTask && (
        <section className="card task-reviews">
          <h2>Submission review</h2>
          {submissions.length === 0 ? <p>No submissions to review.</p> : submissions.map((submission) => (
            <div className="service" key={submission.id}>
              <b>{submission.display_name} · {submission.state}</b>
              <p className="contribution">{submission.contribution}</p>
              {submission.state === 'submitted' && (
                <div className="task-actions">
                  <button onClick={() => run(() => reviewSubmission(submission.id, 'approve'))}>Approve reward</button>
                  <button className="secondary" onClick={() => run(() => reviewSubmission(submission.id, 'reject'))}>Reject</button>
                </div>
              )}
              {submission.reward_state === 'approved_unpaid' && <p className="muted">Approved, unpaid. It is not spendable yet.</p>}
            </div>
          ))}
        </section>
      )}
      {role === 'member' && (
        <section className="card member-account">
          <span className="eyebrow">MEMBER-OWNED EARNINGS</span>
          <h2>Your account and rewards</h2>
          <p>Settled rewards are sent to an account you control. Pending task claims are not personal funds, and paid totals here are history rather than a live wallet balance.</p>
          {accountSummaryUnavailable && <p role="status">Account details are unavailable right now. Refresh this page to try again.</p>}
          {accountSummary && <>
            <div className="metrics earnings-metrics">
              <div className="card"><small>SETTLED REWARDS</small><strong>{formatShannons(accountSummary.rewards.settled_lifetime_shannons)}</strong><p>Lifetime payments recorded</p></div>
              <div className="card"><small>APPROVED · UNPAID</small><strong>{formatShannons(accountSummary.rewards.approved_unpaid_shannons)}</strong><p>Claims awaiting a qualified payout route</p></div>
              <div className="card"><small>PAYOUT IN PROGRESS</small><strong>{formatShannons(accountSummary.rewards.payout_pending_shannons)}</strong><p>Held until settlement is confirmed</p></div>
              <div className="card"><small>RECONCILIATION REQUIRED</small><strong>{formatShannons(accountSummary.rewards.needs_reconciliation_shannons)}</strong><p>Unavailable for retry until checked</p></div>
            </div>
            <div className="account-list">
              <h3>Receiving accounts</h3><button className="secondary" onClick={()=>run(async()=>{await api('/member/account/refresh','POST',{});setAccountSummary(await api('/member/account'));notify('Account liquidity checked independently.');})}>Refresh receiving readiness</button>
              {accountSummary.accounts.length === 0 ? <p>No member-owned receiving account has been verified. Approved rewards stay tracked as unpaid claims.</p> : accountSummary.accounts.map((account) => (
                <article className="service" key={account.network}>
                  <b>{account.network === 'pudge-testnet' ? 'Pudge testnet' : account.network === 'isolated-devnet' ? 'Isolated development network' : 'CKB mainnet'}</b>
                  <p>{account.accountKind==='external_fiber'?'External account · signing and recovery remain with its operator':'Browser-controlled account'}{account.controlVerifiedAt?' · control proof verified':''}</p>
                  <p>{account.state === 'ready' ? 'Receiving route verified' : account.state === 'provisioning' ? 'Account setup in progress' : account.state === 'suspended' ? 'Receiving route suspended' : 'Account closed'}</p>
                  {account.state==='ready'&&account.observedLocalShannons&&<p>{formatShannons(account.observedLocalShannons)} available on independently observed clean channels. This includes existing funds and settled earnings; it is separate from reward history.</p>}
                  {account.state === 'ready' && <p>{formatShannons(account.inboundCapacityShannons)} verified inbound capacity. This is room to receive funds, not an account balance.{account.verifiedAt ? ` Checked ${new Date(account.verifiedAt).toLocaleString()}.` : ''}</p>}
                </article>
              ))}
            </div>
          </>}
          <details className="account-details"><summary>Connect a receiving account</summary>
          <form onSubmit={event=>{const values=formValues(event);run(async()=>{
            sessionStorage.setItem(externalWalletTokenKey,values.authorization);
            const account=await externalWallet('/account');
            const proof=await api<any>('/member/account/challenges','POST',{publicKey:account.publicKey});
            const invoice=await externalWallet('/invoice',{amountShannons:'1',description:proof.description});
            await api('/member/account/connect','POST',{challengeId:proof.id,invoice:invoice.invoice});
            await api('/member/account/refresh','POST',{});setAccountSummary(await api('/member/account'));notify('External account control and receiving liquidity verified.');
          });}}><label>External account session authorization<input name="authorization" type="password" autoComplete="off" required/></label><p>Local devnet connector · authorization stays in this browser tab and the external account connector. It permits one approved 1 CKB purchase, with zero routing fee.</p><button>Connect local external account</button></form>
          <button className="secondary" onClick={()=>run(async()=>{await externalWallet('/account');await api('/member/account/refresh','POST',{});setAccountSummary(await api('/member/account'));notify('Existing external account session restored.');})}>Check existing external session</button>
          <p>You control this account through your external Fiber wallet or node. Its operator controls signing, backup and withdrawal. Twillby does not receive its private keys. Connecting it does not qualify the built-in browser account.</p>
          <details><summary>Connect another Fiber wallet manually</summary><form onSubmit={event=>{const values=formValues(event);run(async()=>setChallenge(await api('/member/account/challenges','POST',{publicKey:values.publicKey})));}}>
            <label>External Fiber public key<input name="publicKey" pattern="(02|03)[0-9a-fA-F]{64}" required /></label>
            <button className="secondary">Create control challenge</button>
          </form>
          {challenge&&<div className="review"><p>Create a signed 1-shannon invoice in your external account with this exact description. This proof invoice must not be paid. Expires {new Date(challenge.expires_at).toLocaleTimeString()}.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{challenge.description}</pre>
            <form onSubmit={event=>{const values=formValues(event);run(async()=>{await api('/member/account/connect','POST',{challengeId:challenge.id,invoice:values.invoice});setChallenge(null);setAccountSummary(await api('/member/account'));notify('Account control verified. Receiving readiness still needs independent verification.');});}}>
              <label>Signed proof invoice<textarea name="invoice" required maxLength={10000}/></label><button>Verify control and connect</button>
            </form>
          </div>}</details></details>
          <details className="account-details"><summary>Withdraw funds or close your account</summary>
          <p>Cooperative closure returns channel funds to this native account's own CKB funding key. Finish pending payments first. The external account operator retains responsibility for backup and key recovery.</p>
          <button className="secondary" onClick={()=>run(async()=>setExitChannels((await externalWallet('/channels')).channels))}>Review account closure</button>
          {exitChannels.map(item=><div className="service" key={item.id}><b>{item.state}</b><p>{formatShannons(item.localShannons)} channel funds · {item.pendingCount} unresolved payments</p><details><summary>Channel receipt details</summary><small>{item.id}</small></details>{item.state==='ChannelReady'&&<button disabled={item.pendingCount>0} onClick={()=>run(async()=>{await externalWallet('/close',{channelId:item.id,confirm:true});setExitChannels((await externalWallet('/channels')).channels);})}>Confirm cooperative closure to my CKB key</button>}{item.closeTransactionHash&&<details><summary>Close transaction</summary><code>{item.closeTransactionHash}</code></details>}</div>)}
          {exitChannels.length>0&&<button className="secondary" onClick={()=>run(async()=>{const receipt=await api<any>('/member/account/confirm-closure','POST',{});setExitReceipt(receipt);setAccountSummary(await api('/member/account'));setExitChannels((await externalWallet('/channels')).channels);notify('Account closure and returned outputs independently verified on CKB.');})}>Verify returned funds on CKB</button>}
          {exitReceipt&&<p>{formatShannons(exitReceipt.returnedShannons)} returned in independently verified live CKB outputs. Account closed.</p>}</details>
          <div className="divider" />
          <h3>Reward history</h3>
          {rewards.length === 0 ? <p>No approved task rewards yet.</p> : rewards.map((reward) => (
            <div className="service" key={reward.id}>
              <b>{reward.title}</b>
              <p>{formatShannons(reward.amount_shannons)} · {reward.state === 'approved_unpaid' ? 'approved; not yet paid' : reward.state === 'payout_pending' ? 'payment being reconciled' : reward.state === 'ambiguous' ? 'payment needs reconciliation; do not retry' : reward.state === 'paid' ? 'settled to your account' : reward.state}</p>
              {reward.state==='approved_unpaid'&&accountSummary?.rewardPayoutEnabled&&<button onClick={()=>run(async()=>{
                const storageKey='twillby:reward-payout:'+reward.id;
                let request=JSON.parse(localStorage.getItem(storageKey)||'null');
                if(!request){const invoice=await externalWallet('/invoice',{amountShannons:reward.amount_shannons,description:'Twillby contribution reward '+reward.id});request={invoice:invoice.invoice,idempotencyKey:crypto.randomUUID()};localStorage.setItem(storageKey,JSON.stringify(request));}
                await api('/member/account/refresh','POST',{});await api('/member/rewards/'+reward.id+'/payout','POST',request);await refresh();setAccountSummary(await api('/member/account'));notify('Reward payment requested. Check the original payment for its receipt.');
              })}>Receive reward in external account</button>}
              {reward.state==='approved_unpaid'&&accountSummary?.rewardPayoutEnabled&&<form onSubmit={event=>{const values=formValues(event);run(async()=>{
                const storageKey='twillby:reward-payout:'+reward.id;
                const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
                if(saved&&saved.invoice!==values.invoice)throw Error('A payout request is saved. Check its status before using a different invoice.');
                const request=saved||{invoice:values.invoice,idempotencyKey:crypto.randomUUID()};
                localStorage.setItem(storageKey,JSON.stringify(request));
                await api('/member/account/refresh','POST',{});
                await api('/member/rewards/'+reward.id+'/payout','POST',request);
                await refresh();setAccountSummary(await api('/member/account'));
              });}}><label>Fresh reward invoice for {formatShannons(reward.amount_shannons)}<textarea name="invoice" maxLength={10000} required/></label><button>Request reward payment</button><p>Your verified account must be ready. This pays from the programme treasury to your own account.</p></form>}
              {reward.payout_attempt_id&&<button className="secondary" onClick={()=>run(async()=>{const result=await api('/member/reward-payouts/'+reward.payout_attempt_id+'/reconcile','POST',{});if(['failed','settled'].includes(result.state))localStorage.removeItem('twillby:reward-payout:'+reward.id);await refresh();setAccountSummary(await api('/member/account'));notify('Reward payment: '+result.state);})}>Check original payment</button>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
