import React, {useMemo, useState} from 'react';
import {parseUnits} from '../asset.js';
import {useAssetMoney} from './assets.js';
import type {Activation, ProgrammeView, SponsorIntegration} from '../consumer-data.js';
import {Icon, Mark} from './art.js';
import {activationApi, explain} from './activation.js';
import {Button, Empty, Segmented, useApp, useAction, useFetch} from './core.js';
import {api} from '../api.js';

const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});

const MILESTONE = `curl -X POST $TWILLBY_ORIGIN/api/sponsor-integrations/handoff/milestone \
  -H "Authorization: Bearer $TWILLBY_KEY" \
  -H "Content-Type: application/json" \
  -d '{"caseId":"CASE_ID_FROM_HANDOFF","requestKey":"ticket-48213-attempt-1","eventId":"replay-7460b1f2","evidence":"Replay passed: final stock A=9, B=3."}'

# 200 {"observed_at":"…","time_to_milestone_seconds":…}`;
const LANGS = [['curl', 'curl'], ['node', 'Node'], ['python', 'Python']] as const;
function snippet(lang: (typeof LANGS)[number][0], origin: string, secret: string) {
  const url = origin + '/api/sponsor-integrations/handoff';
  if (lang === 'node') return `// Run on your server only. Never in the browser.
const res = await fetch('${url}', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ' + process.env.TWILLBY_KEY, // ${secret ? 'the key you just created' : 'your key'}
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({requestKey: supportRequest.id, issue: supportRequest.summary}), // 16-128 chars: letters, digits, _ or -
});
if (!res.ok) throw new Error('Funded help unavailable');
const {url} = await res.json();
return redirect(url); // send the customer here`;
  if (lang === 'python') return `# Run on your server only. Never in the browser.
import os, requests
r = requests.post(
    "${url}",
    headers={"Authorization": "Bearer " + os.environ["TWILLBY_KEY"]},
    json={"requestKey": support_request.id, "issue": support_request.summary},  # 16-128 chars: letters, digits, _ or -
    timeout=10,
)
r.raise_for_status()
return redirect(r.json()["url"])  # send the customer here`;
  return `${secret ? 'export TWILLBY_KEY=' + secret + String.fromCharCode(10, 10) : ''}curl -X POST ${url} \\
  -H "Authorization: Bearer $TWILLBY_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"requestKey":"ticket-48213-attempt-1","issue":"Delayed webhooks overwrite stock."}'

# 200 {"url":"${origin}/app/join/…","expiresAt":"…","allowanceExpiresAt":"…"}`;
}

/** Organizer: let a software company offer funded help inside its own product. Keys are created here and shown once. */
export function Integration({view}: {view: ProgrammeView}) {
  const {run, toast} = useApp();
  const [busy, act] = useAction(run);
  const pid = view.programme.id;
  const money = useAssetMoney(view.programme.settlementAssetId), asset = money.asset;
  const act1 = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 60000);
  const offers = view.offers.filter(o => o.state === 'published');
  const [name, setName] = useState('My product');
  const [limit, setLimit] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [returnUrl, setReturnUrl] = useState('');
  const keys = act1.value?.integrations ?? [];
  const [lang, setLang] = useState<(typeof LANGS)[number][0]>('curl');
  const [copied, setCopied] = useState('');
  const origin = location.origin;
  const milestone = act1.value?.milestone?.definition ?? null;
  const ready = view.programme.status === 'published' && !!milestone && offers.length > 0;
  const chosen = picked.length ? picked : offers.map(o => o.id);
  const amount = useMemo(() => { try { return asset ? parseUnits(limit.trim(), asset) : ''; } catch { return ''; } }, [limit, asset?.id]);

  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1800); } catch { toast('Copy failed. Select the text instead.'); } };
  const create = () => act(async () => {
    setError('');
    try {
      const r = await activationApi.createIntegration(pid, {name: name.trim(), spendingLimit: parseUnits(limit.trim(), asset!), returnUrl: returnUrl.trim() || undefined, offers: chosen.map(offerId => ({offerId}))});
      setSecret(r.secret);
      await act1.reload();
    } catch (e) { setError(explain((e as Error).message) || (e as Error).message); }
  });
  const revoke = (k: SponsorIntegration) => act(async () => {
    try { await activationApi.revokeIntegration(pid, k.id); await act1.reload(); toast('Key revoked'); }
    catch (e) { toast(explain((e as Error).message)); }
  });

  const rotate = (k: SponsorIntegration) => act(async () => {
    try { const result = await activationApi.rotateIntegration(pid, k.id); setSecret(result.secret); await act1.reload(); }
    catch (e) { toast(explain((e as Error).message)); }
  });

  if (!asset) return <Empty spot="community" title="This campaign's asset is not recognised"><p>Amounts are hidden rather than guessed. Reload, or ask the Twillby team.</p></Empty>;
  if (view.programme.status !== 'published') return <Empty spot="community" title="Activate the campaign first"><p>Integrations create sponsored invitations, so the campaign has to be active with a goal and approved experts.</p></Empty>;

  return <div className="integ">
    <header className="integ-h"><span className="eyebrow">Product integration</span><h2>Offer sponsored help where customers get stuck</h2>
      <p className="muted">When a customer hits a blocker in your app, your server asks Twillby for a private link. They land here with an allowance already attached. You pay only for help that is delivered, inside the budget you set.</p></header>

    <ol className="preflight" aria-label="Before you start">{([['Campaign is active', view.programme.status === 'published', 'Overview'], ['Activation goal is set', !!milestone, 'Overview'], ['At least one expert is approved', offers.length > 0, 'Experts tab']] as const).map(([t, ok, where]) => <li key={t} className={ok ? 'ok' : ''}><span aria-hidden="true">{ok ? <Icon name="check" size={14} /> : null}</span><b>{t}</b>{!ok && <small>Do this on {where}</small>}</li>)}</ol>
    {!ready && <p className="notice" role="status"><Icon name="alert" size={18} /><span>{!milestone ? 'Set an activation goal on Overview. ' : ''}{offers.length === 0 ? 'Approve at least one expert on the Experts tab. ' : ''}You can create a key once both are in place.</span></p>}

    <div className="integ-grid">
      <div className="col" style={{gap: 20}}>
        <ol className="setup">
          <li><div className="setup-n">1</div><div className="setup-b"><h3>Create a key</h3>
            <p className="muted small">The key can only start sponsored help for this campaign, with the terms below. It cannot read customer data or move money. It lasts 30 days.</p>
            {secret ? <div className="secret" role="status"><b>Copy your key now. It is shown once.</b><code>{secret}</code>
                <div className="row wrap"><Button tone="primary" small onClick={() => void copy('key', secret)}>{copied === 'key' ? 'Copied' : 'Copy key'}</Button><Button tone="line" small onClick={() => setSecret('')}>I have stored it</Button></div></div>
              : <form className="form" onSubmit={e => { e.preventDefault(); if (ready && amount && name.trim()) void create(); }}>
                  <div className="row wrap" style={{gap: 12}}>
                    <label className="field" style={{flex: '1 1 180px'}}>Name<input value={name} onChange={e => setName(e.target.value)} maxLength={120} required /></label>
                    <label className="field" style={{flex: '1 1 140px'}}>Per request ({asset!.symbol})<input inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} placeholder="0.00002" required /><small>Each customer request gets this much.</small></label></div>
                  <label className="field">Where should customers return to? <span className="muted">(optional)</span><input type="url" inputMode="url" value={returnUrl} onChange={e => setReturnUrl(e.target.value)} placeholder="https://yourproduct.com/resume" pattern="https://[^?#]*" /><small>After help is delivered, Twillby shows a "Return to your product" button. HTTPS only, no query string.</small></label>
                  {offers.length > 1 && <fieldset className="pick"><legend>Experts a customer can use</legend>{offers.map(o => <label key={o.id}><input type="checkbox" checked={chosen.includes(o.id)} onChange={() => setPicked(chosen.includes(o.id) ? chosen.filter(x => x !== o.id) : [...chosen, o.id])} />{o.host} · {o.title}</label>)}</fieldset>}
                  {error && <p className="notice bad" role="alert">{error}</p>}
                  <div><Button tone="primary" busy={busy} disabled={!ready || !amount || !name.trim() || chosen.length === 0}>Create key</Button></div></form>}
          </div></li>
          <li><div className="setup-n">2</div><div className="setup-b"><h3>Call Twillby from your server</h3>
            <p className="muted small">When a signed-in customer asks for help, send one request per support ticket. Retrying with the same <code>requestKey</code> returns the same link.</p>
            <p><a className="link" href="/sponsor-integration.md" target="_blank" rel="noreferrer">Integration and milestone reporting guide</a></p>
            <Segmented label="Language" value={lang} onChange={setLang} options={LANGS} />
            <div className="code"><pre tabIndex={0}>{snippet(lang, origin, secret)}</pre><button type="button" className="link small" onClick={() => void copy('code', snippet(lang, origin, secret))}>{copied === 'code' ? 'Copied' : 'Copy'}</button></div></div></li>
          <li><div className="setup-n">3</div><div className="setup-b"><h3>Send the customer to the link</h3>
            <p className="muted small">The link is private and single use for 30 minutes. The customer signs in or signs up, sees what you are offering, and describes the problem. Their allowance lasts 7 days. After the customer completes the product task, report it from your server at /api/sponsor-integrations/handoff/milestone.</p>
            <ul className="rules"><li>Call from your server, never from a browser. The request must have no cookies or Origin header.</li><li><b>401</b> key unknown, expired or revoked. <b>400</b> bad <code>requestKey</code>. <b>409</b> budget or experts unavailable.</li><li>Send a short technical issue without personal or secret data. Twillby applies the terms set here.</li></ul></div></li>
          <li><div className="setup-n">4</div><div className="setup-b"><h3>Report the result from your product</h3>
            <p className="muted small">Your server checks that the customer's task really works, then reports it once. This is the one fact Twillby cannot know on its own, and it is shown to you as <b>Verified by your product</b>, separate from what the customer or you say.</p>
            <div className="code"><pre tabIndex={0}>{MILESTONE}</pre><button type="button" className="link small" onClick={() => void copy('ms', MILESTONE)}>{copied === 'ms' ? 'Copied' : 'Copy'}</button></div>
            <ul className="rules"><li>Use a stable <code>eventId</code> and keep it with your support record. An identical retry returns the original receipt. A second event for the same case returns <b>409</b>.</li><li>Twillby records the time from request to verification and the settled spend on that case, so you see time to activation and cost per activation on the Outcomes tab.</li><li><b>Returning customer?</b> Send a new <code>requestKey</code> with <code>previousRequestKey</code> from their earlier case. They keep their allowance, and the new case is tracked separately.</li></ul></div></li>
        </ol>

        <section className="panel"><h3 style={{margin: '0 0 6px'}}>Your keys</h3>
          {keys.length === 0 ? <p className="muted small" style={{margin: 0}}>No keys created for this campaign yet.</p> : <div className="list">{keys.map(k => <div className="item" key={k.id}><span className="dot"><Icon name="shield" size={18} /></span><span className="grow"><b>{k.name}</b><small>{k.revoked_at ? 'Revoked' : Date.parse(k.expires_at) <= Date.now() ? 'Expired' : 'Expires ' + short(k.expires_at)}</small></span>{!k.revoked_at && <Button tone="line" small busy={busy} disabled={!!secret} onClick={() => void rotate(k)}>Rotate</Button>}{!k.revoked_at && <Button tone="line" small busy={busy} onClick={() => void revoke(k)}>Revoke</Button>}</div>)}</div>}
          <p className="tiny faint" style={{margin: '10px 0 0'}}>Revoking stops new requests. Invitations and allowances already issued keep their terms.</p></section>
      </div>

      <Demo company={view.community.name} milestone={milestone} limit={amount} fmt={money} />
    </div>
  </div>;
}

const FLOW = ['Customer is stuck', 'Your server asks', 'Customer accepts', 'Help is delivered'] as const;
/** A walk-through of the customer's path using this campaign's real name, goal and terms. Nothing here moves money. */
function Demo({company, milestone, limit, fmt}: {company: string; milestone: string | null; limit: string; fmt: (v: unknown) => string}) {
  const [i, setI] = useState(0);
  return <aside className="demo" aria-label="How it looks to your customer">
    <div className="demo-h"><span className="eyebrow">Preview</span><span className="tag faint">No money moves</span></div>
    <ol className="demo-steps" aria-label="Steps">{FLOW.map((f, n) => <li key={f}><button type="button" aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)}><span>{n + 1}</span>{f}</button></li>)}</ol>
    <div className="demo-stage" aria-live="polite">
      {i === 0 && <div className="app-win"><div className="app-bar"><i /><i /><i /><b>Workshop Planner</b></div>
        <div className="app-body"><p className="err"><Icon name="alert" size={16} /> Your agenda will not download</p><p className="muted small">The planner is a sample product. Any product can offer this at the moment a customer is stuck.</p>
          <button type="button" className="btn primary small" onClick={() => setI(1)}><Icon name="gift" size={16} fill={false} />Get expert help, paid by {company}</button></div></div>}
      {i === 1 && <div className="trace"><code>POST /api/sponsor-integrations/handoff</code><code>Authorization: Bearer ••••  {'{'} "requestKey": "ticket-…", "issue": "Stock webhook retries overwrite inventory" {'}'}</code><code className="ok">200 {'{'} "url": "…/app/join/Qjdf…" {'}'}</code><p className="muted small">Your server sends a request key and a short description of the blocker. The link expires in 30 minutes and works once.</p><button type="button" className="btn primary small" onClick={() => setI(2)}>Redirect the customer</button></div>}
      {i === 2 && <div className="tw-win"><span className="mark"><Mark size={26} /></span><h3>{company} will pay an expert to get you unstuck.</h3>
        <p className="num">{limit ? fmt(limit) : '…'}</p><p className="muted small">set aside for you{milestone ? <>. The goal: <b>{milestone}</b></> : ''}. You never pay.</p>
        <button type="button" className="btn primary small" onClick={() => setI(3)}>Accept and describe my problem</button></div>}
      {i === 3 && <div className="tw-win"><span className="tick"><Icon name="check" size={20} /></span><h3>Back to building</h3>
        <p className="muted small">The customer described the blocker, picked an expert and got help. Your product then verifies the task works and reports it. That shows on the Outcomes tab as verified, apart from what the customer and you say.</p>
        <button type="button" className="btn soft small" onClick={() => setI(0)}>Start over</button></div>}
    </div>
  </aside>;
}
