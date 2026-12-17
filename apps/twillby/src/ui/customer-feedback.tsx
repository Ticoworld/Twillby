import React, {useState} from 'react';
import {EVIDENCE_MAX} from './activation.js';
import {Button} from './core.js';

export type CustomerAnswer = 'resolved' | 'unresolved';

export function customerAnswerEvidence(answer: CustomerAnswer, note: string) {
  return note.trim() || (answer === 'resolved' ? 'Customer answered yes.' : 'Customer answered not yet.');
}

export function CustomerFeedback({busy, onAnswer}: {busy: boolean; onAnswer: (answer: CustomerAnswer, evidence: string) => void}) {
  const [note, setNote] = useState('');
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    const answer = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    if (answer === 'resolved' || answer === 'unresolved') onAnswer(answer, customerAnswerEvidence(answer, note));
  }}>
    <label className="field">Note (optional)<textarea rows={2} value={note} onChange={event => setNote(event.target.value)} maxLength={EVIDENCE_MAX} /></label>
    <div className="row wrap" role="group" aria-label="Did this get you unstuck?">
      <Button type="submit" tone="primary" value="resolved" busy={busy}>Yes</Button>
      <Button type="submit" tone="line" value="unresolved" busy={busy}>Not yet</Button>
    </div>
  </form>;
}
