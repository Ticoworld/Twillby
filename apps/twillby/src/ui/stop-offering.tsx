import React, {useState} from 'react';
import {api} from '../api.js';
import type {Offer} from '../consumer-data.js';
import {Button, Sheet, useApp} from './core.js';

export function StopOffering({offer, onStopped}: {offer: Offer; onStopped?: () => void}) {
  const {refresh, toast} = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function stop() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/commerce/offers/' + encodeURIComponent(offer.id) + '/retire', 'POST', {});
      setOpen(false);
      onStopped?.();
      toast('You stopped offering ' + offer.title + '.');
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(message === 'Finish the work in progress before retiring this service'
        ? 'Finish the work in progress before you stop offering this service.'
        : 'We couldn’t confirm that this service stopped. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button type="button" tone="line" small onClick={() => { setError(''); setOpen(true); }}>Stop offering</Button>
    <Sheet open={open} onClose={() => setOpen(false)} title="Stop offering this service?">
      <div className="col" style={{gap: 12}}>
        <p>Customers can no longer request <strong>{offer.title}</strong>. This is permanent. Past work and receipts stay available.</p>
        {error && <p className="notice warn" role="alert">{error}</p>}
        <div className="row wrap">
          <Button type="button" tone="soft" autoFocus onClick={() => setOpen(false)}>Keep offering</Button>
          <Button type="button" tone="danger" busy={busy} onClick={() => void stop()}>{busy ? 'Stopping…' : 'Stop offering'}</Button>
        </div>
      </div>
    </Sheet>
  </>;
}
