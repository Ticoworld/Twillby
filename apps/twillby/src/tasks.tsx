import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { formatShannons } from './money.js';
import './member-account.css';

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
};

type MemberAccountSummary = {
  accounts: Array<{
    network: string;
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
  const [accountSummaryUnavailable, setAccountSummaryUnavailable] = useState(false);

  useEffect(() => {
    if (role !== 'member') return;
    let active = true;
    api<MemberAccountSummary>('/member/account').then((summary) => {
      if (active) setAccountSummary(summary);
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
                rewardEach: values.rewardEach,
                maxAwards: Number(values.maxAwards),
                closesAt: values.closesAt || undefined,
              });
              await refresh();
              notify('Task draft created.');
            });
          }}>
            <label>Task title<input name="title" maxLength={120} required /></label>
            <label>Contribution brief<textarea name="description" maxLength={10000} rows={4} required /></label>
            <label>Reward per approved contribution (shannons)<input name="rewardEach" inputMode="numeric" pattern="[1-9][0-9]*" required /></label>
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
              <h3>Receiving accounts</h3>
              {accountSummary.accounts.length === 0 ? <p>No member-owned receiving account has been verified. Approved rewards stay tracked as unpaid claims.</p> : accountSummary.accounts.map((account) => (
                <article className="service" key={account.network}>
                  <b>{account.network === 'pudge-testnet' ? 'Pudge testnet' : account.network === 'isolated-devnet' ? 'Isolated development network' : 'CKB mainnet'}</b>
                  <p>{account.state === 'ready' ? 'Receiving route verified' : account.state === 'provisioning' ? 'Account setup in progress' : account.state === 'suspended' ? 'Receiving route suspended' : 'Account closed'}</p>
                  {account.state === 'ready' && <p>{formatShannons(account.inboundCapacityShannons)} verified inbound capacity. This is room to receive funds, not an account balance.{account.verifiedAt ? ` Checked ${new Date(account.verifiedAt).toLocaleString()}.` : ''}</p>}
                </article>
              ))}
            </div>
          </>}
          <div className="divider" />
          <h3>Reward history</h3>
          {rewards.length === 0 ? <p>No approved task rewards yet.</p> : rewards.map((reward) => (
            <div className="service" key={reward.id}>
              <b>{reward.title}</b>
              <p>{formatShannons(reward.amount_shannons)} · {reward.state === 'approved_unpaid' ? 'approved; not yet paid' : reward.state === 'payout_pending' ? 'payment being reconciled' : reward.state === 'ambiguous' ? 'payment needs reconciliation; do not retry' : reward.state === 'paid' ? 'settled to your account' : reward.state}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
