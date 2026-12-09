// Keyboard-only checks: tab order is sensible, focus is visible, dialogs trap and restore focus, Escape closes.
import {chromium} from 'playwright-core';
const origin = process.env.ORIGIN || 'http://127.0.0.1:5199';
const b = await chromium.launch({executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const label = p => p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return ''; const cs = getComputedStyle(e); const vis = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none'; return (e.getAttribute('aria-label') || e.innerText || e.getAttribute('href') || e.tagName).trim().slice(0, 40) + (vis ? '' : ' [NO FOCUS RING]'); });
for (const vp of [{width: 1360, height: 900}, {width: 390, height: 844}]) {
  const tag = vp.width + 'px';
  const p = await (await b.newContext({viewport: vp, reducedMotion: 'reduce'})).newPage();
  await p.goto(origin + '/?fixture=signedout'); await p.waitForTimeout(1500);
  const stops = []; for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); stops.push(await label(p)); }
  console.log(tag, 'landing tab order:', stops.join(' > '));
  ok(stops.every(s => s && !s.includes('NO FOCUS RING')), tag + ' landing: every stop is named and has a visible focus ring');
  await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab');
  const sign = p.getByRole('button', {name: /sign in/i}).first(); await sign.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !!document.activeElement?.closest('dialog')), tag + ' opening sign in moves focus into the dialog');
  let leaked = false; for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); if (await p.evaluate(() => document.activeElement !== document.body && !document.activeElement?.closest('dialog'))) leaked = true; }
  ok(!leaked, tag + ' focus never reaches the page behind the dialog (modal)');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.querySelector('dialog[open]')), tag + ' Escape closes the dialog');
  ok(await p.evaluate(() => document.activeElement?.textContent?.toLowerCase().includes('sign in')), tag + ' focus returns to the Sign in button');
  const q = await (await b.newContext({viewport: vp, reducedMotion: 'reduce'})).newPage();
  await q.goto(origin + '/app/provider?fixture=provider'); await q.waitForTimeout(1800);
  const heads = await q.evaluate(() => [...document.querySelectorAll('h1,h2,h3')].map(h => h.tagName + ':' + h.textContent.trim().slice(0, 24)));
  console.log(tag, 'expert desk headings:', heads.join(' | '));
  ok(await q.evaluate(() => document.querySelectorAll('h1').length === 1), tag + ' expert desk has exactly one h1');
  ok(await q.evaluate(() => [...document.querySelectorAll('button,a')].every(e => (e.getAttribute('aria-label') || e.textContent || '').trim().length > 0 || e.querySelector('img[alt]'))), tag + ' every button and link has an accessible name');
  const snap = await q.locator('body').ariaSnapshot(); ok(/navigation/.test(snap) && /main/.test(snap) && /banner/.test(snap), tag + ' landmarks present (banner, navigation, main)');
}
await b.close(); process.exit(fail ? 1 : 0);
