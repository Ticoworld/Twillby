import React, {useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import type {ProgrammeView} from '../consumer-data.js';
import {Button, Empty, money, useFetch} from './core.js';
import {explain} from './explain.js';

type Cycle = {
  id: string; integrationId: string; name: string; activity: string; threshold: number;
  maxAwards: number; awarded: number; awardShannons: string; closesAt: string; redeemBy: string;
  revokedAt: string | null; offers: {offerId: string}[];
};

const nextWeek = () => {
  const next = new Date(Date.now() + 7 * 86400000);
  return new Date(+next - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const dateLabel = (date: string) => new Date(date).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});

export function Incentives({view}: {view: ProgrammeView}) {
  const path = '/commerce/programmes/' + view.programme.id + '/activation/incentive-cycles';
  const cycles = useFetch<Cycle[]>(() => api(path), [path]);
  const [amount, setAmount] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState<{id: string; secret: string}>();
  const offers = view.offers.filter(offer => offer.state === 'published');
  let commitment: string | undefined;
  try {
    if (amount && /^\d+$/.test(capacity)) commitment = (BigInt(ckbToShannons(amount)) * BigInt(capacity)).toString();
  } catch { /* The amount field is still being edited. */ }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selected.length || !commitment) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    setError('');
    setBusy(true);
    try {
      const result = await api<{id: string; secret: string}>(path, 'POST', {
        integration: {
          name: value('name'), spendingLimit: ckbToShannons(amount), returnUrl: value('returnUrl') || undefined,
          offers: selected.map(offerId => ({offerId})),
        },
        activity: value('activity'), threshold: Number(value('threshold')), maxAwards: Number(capacity),
        ...(value('closesAt') && {closesAt: new Date(value('closesAt')).toISOString()}),
        redeemBy: new Date(value('redeemBy')).toISOString(),
      });
      setConnection(result);
      form.reset();
      setAmount('');
      setCapacity('10');
      setSelected([]);
      await cycles.reload();
    } catch (failure) {
      setError(explain((failure as Error).message));
    } finally {
      setBusy(false);
    }
  }

  if (view.programme.status !== 'published') return <Empty spot="community" title="Publish this campaign first" />;
  return <div className="col">
    {connection && <section className="panel" aria-label="Connect your activity source">
      <h2>Benefit published</h2>
      <p>Give your integration team the cycle ID and server key. Save the key now. You can rotate it under Product.</p>
      <label className="field">Cycle ID<input readOnly value={connection.id} onFocus={event => event.target.select()} /></label>
      <label className="field">Server key<input readOnly value={connection.secret} onFocus={event => event.target.select()} /></label>
      <a className="link" href="/incentive-integration.md" target="_blank" rel="noreferrer">Connect your activity source</a>
      <Button tone="soft" onClick={() => setConnection(undefined)}>Done</Button>
    </section>}
    <section className="panel" aria-label="Published benefits">
      <h2>Customer benefits</h2>
      {cycles.loading && <p role="status">Loading benefits…</p>}
      {cycles.error && <p role="alert">Benefits are unavailable. <button className="link" onClick={() => void cycles.reload()}>Try again</button></p>}
      {cycles.value?.length === 0 && <p className="muted">Published benefits will appear here.</p>}
      {cycles.value?.map(cycle => {
        const status = cycle.revokedAt ? 'Closed' : Date.parse(cycle.redeemBy) <= Date.now() ? 'Expired' :
          Date.parse(cycle.closesAt) <= Date.now() ? 'Redemption only' : 'Accepting activity';
        return <article className="more" key={cycle.id}>
          <h3>{cycle.name}</h3>
          <p>{status} · {cycle.awarded} of {cycle.maxAwards} unlocked · {money(cycle.awardShannons)} per customer</p>
          <p className="muted small">{cycle.threshold} verified activities · Redeem by {dateLabel(cycle.redeemBy)}</p>
          <details><summary>Integration details</summary>
            <p>Event type <code>{cycle.activity}</code></p>
            <p>Cycle ID <code>{cycle.id}</code></p>
            <p>Qualifying activity closes {dateLabel(cycle.closesAt)}.</p>
          </details>
        </article>;
      })}
    </section>
    <section className="panel">
      <h2>Create a customer benefit</h2>
      <p>Choose an activity your business can confirm, such as a completed visit, fulfilled order, or attended class.</p>
      {!offers.length ? <p>Publish an eligible service in Experts before creating a benefit.</p> :
        <form className="form" onSubmit={publish}>
          <label className="field">Benefit name<input name="name" placeholder="After-class coaching" maxLength={120} required /></label>
          <label className="field">Qualifying event type
            <input name="activity" placeholder="class.attended" pattern="[a-zA-Z0-9][a-zA-Z0-9._:\\-]{0,79}" maxLength={80} required />
            <small>Your server sends this exact event type after verifying the activity.</small>
          </label>
          <label className="field">Activities to unlock<input type="number" name="threshold" min={1} max={1000} defaultValue={3} required /></label>
          <label className="field">Funding per customer (CKB)<input value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" placeholder="10" required /></label>
          <label className="field">Number of funded benefits<input type="number" min={1} max={100000} value={capacity} onChange={event => setCapacity(event.target.value)} required /></label>
          <fieldset className="form"><legend>Eligible services</legend>
            {offers.map(offer => <label className="row" key={offer.id}>
              <input type="checkbox" checked={selected.includes(offer.id)} onChange={event => {
                setSelected(event.target.checked ? [...selected, offer.id] : selected.filter(id => id !== offer.id));
              }} />{offer.title} · {money(offer.rate_shannons)}
            </label>)}
          </fieldset>
          <label className="field">Qualifying activity ends (optional)<input type="datetime-local" name="closesAt" /><small>Leave blank to count activity through the redemption deadline.</small></label>
          <label className="field">Redeem by<input type="datetime-local" name="redeemBy" defaultValue={nextWeek()} required /><small>Choose a date within 30 days.</small></label>
          <label className="field">Return to your product (optional)<input type="url" name="returnUrl" placeholder="https://example.com/benefits" /></label>
          {commitment && <p><b>{money(commitment)}</b> will be committed from this campaign’s budget when you publish.</p>}
          {error && <p className="notice warn" role="alert">{error}</p>}
          <Button tone="primary" disabled={!selected.length || !commitment || busy} busy={busy}>Publish benefit</Button>
        </form>}
    </section>
  </div>;
}
