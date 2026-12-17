import React from 'react';
import type {ConsumerData, ProgrammeView, Activity, Offer} from '../consumer-data.js';
import type {CommunityTask} from '../consumer-data.js';
import {Art, Icon, useTilt} from './art.js';
import {sessionRate} from './terms.js';
import {useAssetMoney} from './assets.js';
import {allowanceFor, earnPath, kindInfo, receiptPath, servicePath, statusText, sponsoredFor, type Listing} from './core.js';

export function offerUnavailable(offer: Offer) {
  return offer.available === false || (offer.kind === 'session' &&
    !!offer.provider_availability && offer.provider_availability.availability !== 'reachable');
}

export function helpFunding(data: ConsumerData, {offer, view}: Listing) {
  if (offerUnavailable(offer)) return 'unavailable';
  if (sponsoredFor(data, offer)) return 'sponsored';
  return (view.programme.settlementAssetId ?? 'CKB') === 'CKB' ? 'personal' : 'unavailable';
}

function fundingLabel(data: ConsumerData, l: Listing) {
  const funding = helpFunding(data, l);
  if (funding === 'sponsored') return l.view.community.name + ' pays';
  if (funding === 'personal') return data.personalReady ? 'You pay' : 'Set up your own payment';
  return offerUnavailable(l.offer) ? 'Unavailable right now' : 'Needs sponsor funding';
}

export function OfferCard({l, data, feature, mini, i = 0}: {l: Listing; data: ConsumerData; feature?: boolean; mini?: boolean; i?: number}) {
  const tilt = useTilt<HTMLAnchorElement>();
  const {offer, view} = l;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const info = kindInfo[offer.kind];
  const sponsored = helpFunding(data, l) === 'sponsored';
  return (
    <a ref={tilt.ref} onPointerMove={tilt.onPointerMove} onPointerLeave={tilt.onPointerLeave} href={servicePath(view, offer.id)}
       style={{['--i' as string]: Math.min(i, 10)}} className={'card enter' + (feature ? ' wide' : '') + (mini ? ' mini' : '')} aria-label={`${offer.title}, ${info.label}`}>
      <div className="media"><Art seed={offer.id} kind={offer.kind} hero /><span className="kind-dot" aria-hidden="true"><Icon name={info.icon} size={17} fill={false} /></span></div>
      <div className="body">
        <h3>{offer.title}</h3>
        <div className="meta">{info.label} · {offer.host}{l.also.length > 0 ? ` · in ${l.also.length + 1} communities` : ''}</div>
        <p>{offer.brief}</p>
        <div className="foot">
          <span className="price">{money(offer.rateUnits ?? offer.rate_shannons)}{offer.kind === 'session' && <small> {sessionRate(offer.unit_seconds)}</small>}</span>
          <span className={'pay' + (sponsored ? ' sponsored' : '')}>{fundingLabel(data, l)}</span>
        </div>
      </div>
    </a>
  );
}

export function Ticket({task, view}: {task: CommunityTask; view: ProgrammeView}) {
  const status = task.my_reward_state === 'paid' ? 'Received' : task.my_reward_state === 'approved_unpaid' ? 'Approved' : task.my_submission_state === 'submitted' ? 'In review' : task.my_submission_state === 'rejected' ? 'Not accepted' : null;
  const left = task.max_awards - task.approved_awards;
  const money = useAssetMoney(view.programme.settlementAssetId), symbol = money.asset?.symbol ?? '';
  return (
    <a className="ticket" href={earnPath(view, task.id)} aria-label={`${task.title}, reward ${money(task.reward_each)}`}>
      <div className="stub"><span className="num">{money(task.reward_each).replace(' ' + symbol, '')}</span><small>{symbol} reward</small></div>
      <div className="info">
        <b>{task.title}</b>
        <p>{task.description}</p>
        <div className="row wrap small faint" style={{gap: 8}}>
          <span>{view.community.name}</span>
          {status ? <span className={'tag ' + (status === 'Received' ? 'mint' : status === 'Not accepted' ? 'rose' : 'sun')}>{status}</span> : left > 0 && <span>{left} of {task.max_awards} left</span>}
        </div>
      </div>
    </a>
  );
}

export function ActivityRow({view, item}: {view: ProgrammeView; item: Activity}) {
  const personal = item.funding === 'personal';
  const state = item.state;
  const money = useAssetMoney(view.programme.settlementAssetId);
  return (
    <a className="item" href={receiptPath(view, item.id)}>
      <span className={'dot ' + (personal ? 'mint' : 'sun')}><Icon name={state === 'finished' ? 'check' : state === 'failed' ? 'alert' : 'clock'} size={20} /></span>
      <span className="grow"><b>{item.title}</b><small>{statusText(state)} · {new Date(item.created_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</small><span className="item-foot"><span className="num">{money(item.spent_shannons)}</span><span className={'pay ' + (personal ? 'personal' : 'sponsored')}>{personal ? 'You paid' : view.community.name}</span></span></span>
    </a>
  );
}

/** Stacked threads showing where a programme's allocation is: paid, held, promised, available. */
export function BudgetBar({assetId, allocation, spent, held, tasks}: {assetId?: string; allocation: bigint; spent: bigint; held: bigint; tasks: bigint}) {
  const money = useAssetMoney(assetId);
  const free = allocation - spent - held - tasks;
  const pct = (v: bigint) => (allocation > 0n ? Number((v > 0n ? v : 0n) * 10000n / allocation) / 100 : 0);
  const parts = [['Paid to experts', spent, 'var(--violet)'], ['Held for ongoing work', held, 'var(--sun)'], ['Set aside for rewards', tasks, 'var(--mint)'], ['Left to use', free, 'var(--surface-2)']] as const;
  return <>
    <div className="bar" role="img" aria-label={parts.map(([n, v]) => `${n}: ${money(String(v > 0n ? v : 0n))}`).join('. ')}>{parts.map(([n, v, c]) => <i key={n} style={{width: pct(v) + '%', background: c}} />)}</div>
    <div className="legend" style={{marginTop: 10}}>{parts.map(([n, v, c]) => <span key={n}><i style={{background: c, boxShadow: n === 'Left to use' ? 'inset 0 0 0 1px var(--line-2)' : undefined}} />{n} <b className="num" style={{color: 'var(--ink)'}}>{money(String(v > 0n ? v : 0n))}</b></span>)}</div>
  </>;
}

export function Ring({value, max, size = 150, color = 'var(--mint-2)', track = 'rgba(255,255,255,.16)', children}: {value: number; max: number; size?: number; color?: string; track?: string; children?: React.ReactNode}) {
  const r = 52, c = 2 * Math.PI * r, k = max > 0 ? Math.min(1, value / max) : 0;
  return <div className="meter-ring" style={{width: '100%', maxWidth: size, aspectRatio: '1'}}>
    <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r={r} fill="none" stroke={track} strokeWidth="11" /><circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - k)} /></svg>
    <div className="center">{children}</div>
  </div>;
}

export function SponsorNote({data, offer}: {data: ConsumerData; offer: Parameters<typeof allowanceFor>[1]}) {
  const a = allowanceFor(data, offer);
  const money = useAssetMoney(offer.settlementAssetId);
  if (a.left <= 0n) return null;
  return <span className="pay sponsored">{money(String(a.left))} in sponsored help left</span>;
}

/** Show the presence reported by the server separately from service and payment availability. */
export const presenceLabel = {online: 'Online now', busy: 'In a session', away: 'Away, may reply later'} as const;
/** Online experts first; offers without presence (guides) keep their place after them. */
export const presenceRank = (o: {host_presence?: keyof typeof presenceLabel}) => ({online: 0, busy: 1, away: 2})[o.host_presence ?? 'away'];

export function ExpertRow({l, data, i = 0, as = 'a'}: {l: Listing; data: ConsumerData; i?: number; as?: 'a' | 'div'}) {
  const {offer, view} = l;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const sponsored = helpFunding(data, l) === 'sponsored';
  const maxSeconds = offer.max_units * offer.unit_seconds;
  const Tag = as as 'a';
  return <Tag className="expert enter" style={{['--i' as string]: Math.min(i, 8)}} {...(as === 'a' ? {href: servicePath(view, offer.id), 'aria-label': `${offer.title}, ${offer.host}`} : {})}>
    <span className="face"><Art seed={offer.host_id || offer.id} kind="session" /></span>
    <span className="who"><b>{offer.title}</b><span>{kindInfo[offer.kind].label} · {offer.host}</span>{!offerUnavailable(offer) && offer.host_presence && <small className={'presence ' + offer.host_presence}>{presenceLabel[offer.host_presence]}</small>}</span>
    <span className="rate"><b className="num">{money(offer.rateUnits ?? offer.rate_shannons)}</b><small>{offer.kind === 'session' ? `${sessionRate(offer.unit_seconds)}${maxSeconds ? ` · up to ${maxSeconds} seconds` : ''}` : offer.kind === 'review' ? 'fixed price · written review' : 'one-time'}</small>
      <small className={sponsored ? 'by' : ''}>{fundingLabel(data, l)}</small></span>
  </Tag>;
}
