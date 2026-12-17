import React from 'react';
import {Icon} from './art.js';
import {durationText} from './terms.js';

export function SessionSummary({seconds, payments, total}: {seconds: number; payments: number; total: string}) {
  return <>{durationText(seconds)} of paid time · {payments} {payments === 1 ? 'payment' : 'payments'} · {total}</>;
}

export function RejoinNotice() {
  return <p className="notice warn" role="status"><Icon name="alert" size={20} /><span><b>You left the call.</b> Press Rejoin session within 90 seconds to continue. Nothing is charged while you are away.</span></p>;
}

export function latestSessionNotes(units: {delivery?: {notes?: string; markdown?: string}}[]) {
  const delivery = [...units].reverse().find(unit => unit.delivery)?.delivery;
  if (!delivery || delivery.notes !== undefined) return delivery?.notes ?? '';
  const legacy = /^## Session checkpoint \d+\n\n([\s\S]*?)\n\n### Receipt\nThe provider independently observed the service interval and verified its payment\.$/.exec(delivery.markdown ?? '');
  return legacy && legacy[1] !== 'Your host has not published shared notes for this block.' ? legacy[1] : '';
}
