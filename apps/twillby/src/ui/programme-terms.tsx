import React from 'react';
import type {Activation, ProgrammeView} from '../consumer-data.js';
import {useAssetMoney} from './assets.js';
import {priceTerms, releaseRule} from './terms.js';

/** How one campaign works, from what the server holds: who gets help, what it can buy, how success is known and where the customer goes back to. */
export function ProgrammeTerms({view, activation, onGo}: {view: ProgrammeView; activation: Activation; onGo: (tab: 'experts' | 'product' | 'customers') => void}) {
  const money = useAssetMoney(view.programme.settlementAssetId);
  const offers = view.offers.filter(o => o.state === 'published');
  const keys = (activation.integrations ?? []).filter(k => !k.revoked_at && Date.parse(k.expires_at) > Date.now());
  const returns = [...new Set(keys.flatMap(k => k.return_url ? [k.return_url] : []))];
  const productReviews = offers.some(o => o.kind === 'review' && o.outcome_authority === 'product_verifier');
  const edit = (tab: 'experts' | 'product' | 'customers', label: string) => <button type="button" className="link small" onClick={() => onGo(tab)}>{label}</button>;
  return <section className="panel" aria-label="How this campaign works">
    <h2 style={{margin: '0 0 6px'}}>How this campaign works</h2>
    <dl className="sum cd-terms">
      <div><dt>Who gets help</dt><dd>{keys.length ? 'Customers your product sends, and customers you invite.' : 'Customers you invite.'} Each gets their own limit inside your budget and never pays. {edit('customers', 'Manage customers')}</dd></div>
      <div><dt>Services and terms</dt><dd>{offers.length ? <ul className="olist">{offers.map(o => <li key={o.id}><span><b>{o.title}</b> <span className="muted">· {o.host}</span><br />{priceTerms(o, money)} {releaseRule(o)}</span></li>)}</ul> : 'No service is approved yet. '}{edit('experts', offers.length ? 'Manage experts' : 'Invite an expert')}</dd></div>
      <div><dt>Verification</dt><dd>{activation.milestone ? <>Success means: {activation.milestone.definition}. {keys.length ? 'Your product reports it from your server.' : 'Connect your product so it can report this itself; until then you record it by hand.'}{productReviews ? ' Product-verified reviews are paid only after that report.' : ''}</> : 'Set the activation goal to say what success means.'}</dd></div>
      <div><dt>Handoff and return</dt><dd>{keys.length ? returns.length ? 'Customers return to ' + returns.join(', ') + '.' : 'Your product opens help with a private link. No return address is set.' : 'Not connected. Customers join from the invitation link.'} {edit('product', keys.length ? 'Manage connection' : 'Connect your product')}</dd></div>
    </dl>
  </section>;
}
