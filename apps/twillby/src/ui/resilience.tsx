import React, {useEffect, useState} from 'react';
import {Spot} from './art.js';

/** Last line of defence: a render error shows a way out instead of a blank screen. Payment state lives on the server, so reloading is safe. */
export class ErrorBoundary extends React.Component<{children: React.ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch(error: unknown) { console.error('Screen failed to render', error instanceof Error ? error.message : 'unknown'); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="page narrow" role="alert"><div className="invite-card"><Spot name="error" /><h1>This screen broke</h1>
      <p className="muted">Nothing was lost. Payments already started keep going on the server.</p>
      <div className="row wrap" style={{justifyContent: 'center'}}><button className="btn primary" onClick={() => location.reload()}>Reload</button><a className="btn soft" href="/app">Go home</a></div></div></div>;
  }
}

/** Thin status strip for connection trouble. Shown only while true, never as a toast that disappears. */
export function ConnectionBar({stale, retry}: {stale: boolean; retry: () => void}) {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); }; }, []);
  if (online && !stale) return null;
  return <div className="conn" role="status" aria-live="polite">{!online ? <span>You are offline. Payments already started continue on the server. This screen updates when you reconnect.</span> : <><span>We could not refresh just now. What you see may be a little behind.</span><button className="link" onClick={retry}>Retry</button></>}</div>;
}
