import React, {useState} from 'react';
import {api} from '../api.js';
import {Mark} from './art.js';
import {Button} from './core.js';

/** "Forgot password?" on the sign-in form. Twillby sends no email: the request reaches the operator, who sends a one-time link. */
export function ForgotPassword({onBack}: {onBack: () => void}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '');
    setBusy(true); setError('');
    try { await api('/auth/request-password-reset', 'POST', {email, redirectTo: '/app/reset'}); setSent(true); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (sent) return <div className="form">
    <p className="notice good" role="status">Request sent. If this email has an account, the Twillby team will email you a reset link. It works for one hour.</p>
    <button type="button" className="link" onClick={onBack}>Back to sign in</button>
  </div>;
  return <form className="form" onSubmit={submit}>
    <p className="muted" style={{margin: 0}}>Enter your account email. The Twillby team will send you a link to choose a new password.</p>
    <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
    {error && <p className="notice bad" role="alert">{error}</p>}
    <Button tone="primary" block busy={busy}>{busy ? 'One moment…' : 'Request reset link'}</Button>
    <button type="button" className="link" onClick={onBack}>Back to sign in</button>
  </form>;
}

/** /app/reset?token=… : choose a new password. Signs out every other session. */
export function ResetPassword() {
  const q = new URLSearchParams(location.search), token = q.get('reset') ?? q.get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (v.password !== v.again) { setError('The two passwords are different.'); return; }
    setBusy(true); setError('');
    try { await api('/auth/reset-password', 'POST', {token, newPassword: v.password}); setDone(true); }
    catch (e) { const m = (e as Error).message; setError(/token/i.test(m) ? 'This link has expired or was already used. Ask for a new one.' : m); }
    finally { setBusy(false); }
  }
  return <main className="page narrow" style={{maxWidth: 440, paddingTop: 64}}>
    <a href="/" aria-label="Twillby home"><Mark size={36} /></a>
    <h1 style={{margin: '18px 0 8px'}}>{done ? 'Password changed' : 'Choose a new password'}</h1>
    {done ? <><p className="muted">Sign in with your new password. Other devices were signed out.</p><a className="btn primary block" href="/app">Sign in</a></>
      : !token ? <p className="notice bad" role="alert">This reset link is incomplete. Ask for a new one from the sign-in screen.</p>
      : <form className="form" onSubmit={submit}>
        <label className="field">New password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /><small>At least 12 characters.</small></label>
        <label className="field">Type it again<input name="again" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
        {error && <p className="notice bad" role="alert">{error}</p>}
        <Button tone="primary" block busy={busy}>{busy ? 'One moment…' : 'Save new password'}</Button>
      </form>}
  </main>;
}
