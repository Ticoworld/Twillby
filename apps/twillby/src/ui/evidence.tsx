import {useState} from 'react';
import {Logo} from './art.js';
import {AS_OF, CLASSES, EXPLORER, HUMAN, LIMITS, MULTIHOP, OPEN_ITEMS, OUTCOMES, PAYMENTS, RECONCILIATIONS, TIMINGS_NOTE, type EvidenceClass, type Source} from './evidence-data.js';
import './evidence.css';

export const RELAY_URL = 'https://twillby-relay.getmatterkeep.com/';
const EARNING_PASS = '/app/benefit/538135cf-4e13-40d4-a9d7-4f08bf229f20';

const Chip = ({cls}: {cls: EvidenceClass}) => <span className={'ev-chip ev-' + cls}>{CLASSES[cls].label}</span>;
const Src = ({s}: {s: Source}) => <a className="ev-src link" href={'https://github.com/Ticoworld/Twillby/blob/main/' + s.doc + '#' + s.section.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-')} target="_blank" rel="noreferrer">Record: {s.section}</a>;
const when = (d: string) => /^\d{4}-/.test(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'}) : d;
const ms = (n: number) => n.toLocaleString('en-US') + ' ms';

function Hash({value, end}: {value?: string; end?: string}) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="ev-hash">Payment hash ending <code>{end}</code> <small>(the record kept only the end)</small></span>;
  return <span className="ev-hash"><code title={value}>{value.slice(0, 12)}…{value.slice(-8)}</code>
    <button type="button" className="link small" onClick={() => { void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }} aria-label={'Copy full payment hash ending ' + value.slice(-8)}>{copied ? 'Copied' : 'Copy full hash'}</button></span>;
}

/** Registration-free. Reads no API: every figure is a dated record from evidence-data.ts. */
export default function EvidencePage() {
  const [only, setOnly] = useState<EvidenceClass | 'all'>('all');
  const show = (c: EvidenceClass) => only === 'all' || only === c;
  const payments = PAYMENTS.filter(p => show(p.cls)), timed = PAYMENTS.filter(p => p.ms && show(p.cls));
  const filters: [EvidenceClass | 'all', string][] = [['all', 'All records'], ['public', 'Public site'], ['isolated', 'Separate system'], ['operator', 'Manual Fiber test']];
  return <div className="ev">
    <header className="ev-top"><a href="/" aria-label="Twillby home"><Logo /></a><nav aria-label="Evidence"><a href="#settlements">Settlements</a><a href="#money">Earnings and spend</a><a href="#outcomes">Outcomes</a><a href="#timings">Timings</a><a href="#multihop">Routed experiment</a><a href="#human">Human validation</a></nav></header>
    <main className="ev-main" id="main">
      <h1>What is real, and what is not.</h1>
      <p className="ev-lede">Twillby runs on the Pudge test network, so no funds here have monetary value. This page lists what we actually did, with the date and the record each fact comes from. It is a dated record, not live statistics, and it does not read any ledger.</p>
      <p className="ev-asof" role="note"><b>Records as of {AS_OF}.</b> Where a record kept only the end of a payment hash, only the end is shown. No customer identities, credentials or private campaign details appear.</p>

      <p id="download"><a className="link" href="/assets/qualification-evidence.json" download>Download all records (JSON)</a></p>
      <section aria-labelledby="ev-classes" className="ev-legend"><h2 id="ev-classes">Five kinds of record, kept apart</h2>
        <ul>{(Object.keys(CLASSES) as EvidenceClass[]).map(c => <li key={c}><Chip cls={c} /><span>{CLASSES[c].means}</span></li>)}</ul></section>

      <div className="ev-filter" role="group" aria-label="Filter records">{filters.map(([k, l]) => <button key={k} type="button" className={only === k ? 'on' : ''} aria-pressed={only === k} onClick={() => setOnly(k)}>{l}</button>)}</div>

      <section id="settlements" aria-labelledby="ev-s"><h2 id="ev-s">Payments over Fiber</h2>
        <p className="ev-sub">Each row is one payment from a sponsor to an expert. “Success” and “Paid” are what each side’s Fiber node reported.</p>
        {payments.length === 0 ? <p className="ev-none">No records of this kind.</p> : <ul className="ev-list">{payments.map(p => <li key={(p.hash ?? p.hashEnd) + p.service}>
          <div className="ev-row"><Chip cls={p.cls} /><b>{p.service}</b>{p.amount && <span>{p.amount}</span>}{p.fee !== undefined && <span>Routing fee {p.fee}</span>}<span className="ev-date">{when(p.date)}</span></div>
          <div className="ev-meta">{p.where}. {p.result.replace(/\.$/, '')}.</div><Hash value={p.hash} end={p.hashEnd} /><Src s={p.src} /></li>)}</ul>}
      </section>

      <section id="money" aria-labelledby="ev-m"><h2 id="ev-m">Provider earnings and sponsor spend</h2>
        <p className="ev-sub">Spend recorded by the sponsor’s ledger, set against what the expert received. Different currencies are never added together.</p>
        <ul className="ev-list">{RECONCILIATIONS.filter(r => show(r.cls)).map(r => <li key={r.title}><div className="ev-row"><Chip cls={r.cls} /><b>{r.title}</b><span className="ev-date">{when(r.date)}</span></div>
          <ul className="ev-lines">{r.lines.map(l => <li key={l}>{l}</li>)}</ul>{r.caveat && <p className="ev-caveat">{r.caveat}</p>}<Src s={r.src} /></li>)}</ul>
      </section>

      <section id="outcomes" aria-labelledby="ev-o"><h2 id="ev-o">Verified outcomes, and who verified them</h2>
        <p className="ev-sub">A finished session is not an outcome. These are results reported by the originating product’s own server, kept apart from what the customer or sponsor said.</p>
        <ul className="ev-list">{OUTCOMES.filter(o => show(o.cls)).map(o => <li key={o.claim + o.date}><div className="ev-row"><Chip cls={o.cls} /><b>{o.claim}</b><span className="ev-date">{when(o.date)}</span></div>
          <div className="ev-meta">Reported by: <b>{o.product}</b></div><ul className="ev-lines">{o.lines.map(l => <li key={l}>{l}</li>)}</ul><Src s={o.src} /></li>)}</ul>
        <p className="ev-caveat">We created all of these ourselves to test the product. None came from an outside customer.</p>
      </section>

      <section id="timings" aria-labelledby="ev-t"><h2 id="ev-t">Payment timings</h2>
        {timed.length === 0 ? <p className="ev-none">No timings of this kind.</p> : <ul className="ev-list ev-timings">{timed.map(p => <li key={p.hash}><div className="ev-row"><Chip cls={p.cls} /><b>{p.service}</b><span className="ev-ms">{ms(p.ms!)}</span><span className="ev-date">{when(p.date)}</span></div><div className="ev-meta">{p.msNote}.</div></li>)}
          {only !== 'public' && only !== 'isolated' && <li><div className="ev-row"><Chip cls="operator" /><b>Routed payment through one relay</b><span className="ev-ms">{ms(MULTIHOP.success.ms)}</span><span className="ev-date">{when(MULTIHOP.date)}</span></div><div className="ev-meta">Native sender session, experiment only.</div></li>}</ul>}
        <p className="ev-caveat">{TIMINGS_NOTE}</p>
      </section>

      <section id="multihop" aria-labelledby="ev-h" className="ev-multi"><h2 id="ev-h">A payment routed through a relay <Chip cls="operator" /></h2>
        <p className="ev-warn"><b>Manual Fiber test, not a product payment.</b> It was set up by hand, directly on Fiber, and did not pass through the product’s ledger.</p>
        <ul className="ev-lines">
          <li>Three fresh keys (sender, relay, receiver) were funded in transaction <a className="link" href={EXPLORER + MULTIHOP.funding.hash} rel="noreferrer">{MULTIHOP.funding.hash.slice(0, 12)}…{MULTIHOP.funding.hash.slice(-8)}</a> on the Pudge explorer.</li>
          <li>One payment (<Hash value={MULTIHOP.success.hash} />) reached Success and Paid in {ms(MULTIHOP.success.ms)}.</li>
          <li>Balances after reconciling both channels: the sender lost <b>{MULTIHOP.success.sender}</b> units of test SUSD (100,000,000 units = 1 SUSD), the receiver gained <b>{MULTIHOP.success.receiver}</b>, and the relay gained <b>{MULTIHOP.success.relay}</b> as its fee.</li>
          <li>{MULTIHOP.firstAttempt}</li>
          <li>{MULTIHOP.expiry.note} (<Hash value={MULTIHOP.expiry.hash} />)</li>
        </ul>
        <p className="ev-caveat">{MULTIHOP.followThrough}</p><Src s={MULTIHOP.src} /></section>

      <section id="human" aria-labelledby="ev-hu"><h2 id="ev-hu">Human validation <Chip cls="human" /></h2>
        <div className="ev-none ev-strong"><b>{HUMAN.recorded}</b><ul className="ev-lines">{HUMAN.lines.map(l => <li key={l}>{l}</li>)}</ul><Src s={HUMAN.src} /></div>
      </section>

      <section aria-labelledby="ev-open"><h2 id="ev-open">Not done or not proven yet</h2>
        <ul className="ev-list">{OPEN_ITEMS.map(o => <li key={o.title}><b>{o.title}</b><p className="ev-meta">{o.body}</p><Src s={o.src} /></li>)}</ul></section>

      <section aria-labelledby="ev-sample"><h2 id="ev-sample">Sample data <Chip cls="sample" /></h2>
        <p>The <a className="link" href="/app/sponsored?tour=sponsored">guided tour</a> shows the real screens on made-up data. Everything in it is labelled “Sample tour” and none of it appears above.</p></section>

      <section aria-labelledby="ev-check" className="ev-check"><h2 id="ev-check">Check it yourself</h2>
        <ul className="ev-lines">
          <li><a className="link" href={RELAY_URL + 'practice/'} rel="noreferrer">Relay Practice Store</a> offers a capped SUSD benefit after a passing inventory replay.</li>
          <li><a className="link" href={RELAY_URL} rel="noreferrer">Relay</a>: a live sponsored-help trial on the test network. Places are limited, and a live session needs an expert connected at that moment.</li>
          <li><a className="link" href={EARNING_PASS}>The public earning pass</a>: sign-up is required. A merchant confirms your activity before benefits unlock.</li>
          <li>On-chain funding transactions, such as the one above, can be opened on the <a className="link" href="https://pudge.explorer.nervos.org/" rel="noreferrer">Pudge explorer</a>.</li>
        </ul>
        {LIMITS.map(l => <p className="ev-caveat" key={l}>{l}</p>)}
      </section>
    </main>
  </div>;
}
