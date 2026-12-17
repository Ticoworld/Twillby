import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import type {Offer, ProgrammeView} from '../consumer-data.js';
import {Icon, Mark} from './art.js';
import {Button, allowanceFor, kindInfo, useApp, useAction, type Member} from './core.js';
import {useAssetMoney} from './assets.js';
import {authorize} from './member-pages.js';

/** Another application asked to buy a service with the same sponsored access. This page shows exactly what will be charged,
 *  who pays, and what is left, then hands the result back. Nothing here grants access: only a verified settlement does. */
export function ExternalCheckout({view, offer, member, rememberPlanner}: {view: ProgrammeView; offer: Offer; member: Member; rememberPlanner: (id: string) => void}) {
  const {data, run, refresh} = useApp();
  const d = data!;
  const [busy, act] = useAction(run);
  const money = useAssetMoney(view.programme.settlementAssetId), token = (view.programme.settlementAssetId ?? 'CKB') !== 'CKB';
  const fee = token ? 0n : BigInt(d.status.maxFeeShannons);
  const charge = BigInt(offer.rateUnits ?? offer.rate_shannons) + fee;
  const allow = allowanceFor(d, offer);
  const funding: 'sponsored' | 'personal' = allow.covers ? 'sponsored' : 'personal';
  const blocked = funding === 'personal' && (!d.personalReady || token);
  // The app's name is shown only when the server verifies the signed request. A referrer is never trusted as identity.
  const [app, setApp] = useState<{name: string; origin: string} | null | undefined>();
  useEffect(() => {
    const q = new URLSearchParams(location.search), challenge = q.get('planner'), plannerRequest = q.get('planner_request');
    if (!challenge || !plannerRequest) { setApp(null); return; }
    let live = true;
    api<{external_app: {name: string; origin: string}}>('/commerce/external-checkout/context', 'POST', {offerId: offer.id, challenge, plannerRequest})
      .then(r => live && setApp(r.external_app)).catch(() => live && setApp(null));
    return () => { live = false; };
  }, [offer.id]);
  const from = app?.name ?? '';
  const after = allow.covers ? allow.left - charge : null;
  const openReceipt = (path: string) => {
    history.replaceState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };
  return <div className="page narrow"><div className="xco">
    <div className="xco-link" aria-hidden="true"><span className="app">{from ? from.slice(0, 1).toUpperCase() : '↗'}</span><i /><span className="app tw"><Mark size={28} /></span></div>
    <h1>{app === undefined ? 'Checking the request…' : from ? from + ' is asking to buy this' : 'Another app is asking to buy this'}</h1>
    {app ? <p className="small muted" style={{margin: 0}}>Verified · {new URL(app.origin).host}</p> : app === null ? <div className="notice warn" role="alert"><Icon name="alert" size={20} /><span><b>We could not verify this request.</b> Nothing has been charged. Go back to the app you came from and start checkout again.</span></div> : null}
    <dl className="xco-rows">
      <div><dt>Service</dt><dd>{offer.title}<small>{kindInfo[offer.kind].label} · {offer.host}</small></dd></div>
      <div><dt>Charge</dt><dd className="num">{money(String(charge))}<small>{fee > 0n ? 'includes up to ' + money(String(fee)) + ' network fee' : 'exact, one time'}</small></dd></div>
      <div><dt>Paid by</dt><dd>{allow.covers ? view.community.name : 'Your own account'}<small>{allow.covers ? 'Sponsored access. Nothing leaves your account.' : allow.reason || 'Not covered by sponsored access'}</small></dd></div>
      {after !== null && <div><dt>Left after</dt><dd className="num">{money(String(after > 0n ? after : 0n))}</dd></div>}
    </dl>
    {blocked ? <div className="notice warn" role="status"><Icon name="alert" size={20} /><span>{allow.reason ? allow.reason + '. ' : 'This is not covered by your sponsored access. '}You have no personal account to pay with instead.</span></div> : null}
    <Button tone="primary" block busy={busy} disabled={blocked || !app} onClick={() => void act(async () => authorize({view, offer, member, funding, cap: String(charge), rememberPlanner, go: openReceipt, refresh}))}>{busy ? 'Approving…' : 'Approve purchase'}</Button>
    <p className="tiny faint" style={{textAlign: 'center'}}>Access is granted by the app only after payment is confirmed.</p>
    {app && <a className="link small" href={app.origin} style={{textAlign: 'center'}} onClick={event => { event.preventDefault(); location.replace(app.origin); }}>Cancel and return to {app.name}</a>}
  </div></div>;
}

const STEPS = ['Approved', 'Payment pending', 'Paid · Checking access'] as const;
/** Progress for a purchase that began in another app. Driven only by the agreement state read back from the server. */
export function ExternalProgress({agreement, error, onRetry, onCheck}: {agreement: any; error: boolean; onRetry: () => void; onCheck: () => void}) {
  const settled = agreement.units?.some((u: any) => u.state === 'settled');
  const failed = agreement.state === 'failed';
  const at = failed ? 1 : settled ? 2 : agreement.state === 'authorized' ? 0 : 1;
  return <div className={'xprog' + (failed ? ' bad' : '')} role="status" aria-live="polite">
    <ol>{STEPS.map((s, i) => <li key={s} className={failed && i === at ? 'bad' : i < at ? 'done' : i === at ? 'now' : ''}><span>{i < at ? <Icon name="check" size={14} /> : failed && i === at ? <Icon name="alert" size={14} /> : i === at && at === 1 ? <i className="spin" /> : i + 1}</span>{s}</li>)}</ol>
    {failed && <p><b>The payment did not go through.</b> Nothing was granted and nothing was charged to you. <button className="link" onClick={onCheck}>Check status again</button></p>}
    {error && !failed && <p><b>Paid, but we could not send you back automatically.</b> Your receipt is below. <button className="link" onClick={onRetry}>Try again</button></p>}
    {!failed && !error && settled && <p>Return to the app so it can check your access.</p>}
  </div>;
}
