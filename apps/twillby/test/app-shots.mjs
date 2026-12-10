// Visual QA for app pages on fixtures. PAGES="name=/path?fixture=x,..." SIZE=desktop|mobile OUT=dir
import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';
const origin = process.env.ORIGIN || 'http://127.0.0.1:5199';
const out = process.env.OUT || 'app-shots'; mkdirSync(out, {recursive: true});
const b = await chromium.launch({executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const vp = process.env.SIZE === 'mobile' ? {width: 390, height: 844} : {width: 1440, height: 900};
const p = await (await b.newContext({viewport: vp, colorScheme: process.env.SCHEME || 'light'})).newPage();
for (const spec of (process.env.PAGES || '').split(',')) {
  const i = spec.indexOf('='), name = spec.slice(0, i), path = spec.slice(i + 1);
  await p.goto(origin + path); await p.waitForTimeout(1500); await p.waitForSelector('.kpis,.page h1', {timeout: 8000}).catch(() => {}); await p.waitForTimeout(2500);
  await p.screenshot({path: `${out}/${process.env.SIZE || 'desktop'}-${name}.png`, fullPage: true});
}
await b.close();
