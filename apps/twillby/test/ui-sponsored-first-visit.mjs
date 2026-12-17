import {chromium} from 'playwright-core';

const browser = await chromium.launch({executablePath: process.env.TWILLBY_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
  const page = await browser.newPage({viewport: {width: 375, height: 844}, reducedMotion: 'reduce'});
  const url = 'http://127.0.0.1:5214/app/sponsored?offerId=x&planner=x&planner_request=x&fixture=sponsored';
  await page.goto(url);
  await page.getByRole('heading', {name: 'Start from the business that sponsors you', exact: true}).waitFor();
  await page.evaluate(() => localStorage.setItem('twillby:sponsored:seen', '1'));
  await page.reload();
  await page.getByRole('heading', {name: 'Your help session has ended', exact: true}).waitFor();
  console.log('First-time Planner visitor fixture flow passed at 375px');
} finally {
  await browser.close();
}
