import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser = await chromium.launch({executablePath: process.env.TWILLBY_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
  const page = await browser.newPage({viewport: {width: 375, height: 844}, reducedMotion: 'reduce'});
  await page.goto('http://127.0.0.1:5214/?fixture=signedout');
  await page.getByRole('button', {name: 'Sign in', exact: true}).first().click();
  await page.getByRole('button', {name: 'Forgot password?', exact: true}).click();
  await page.getByLabel('Email', {exact: true}).fill('ada@example.test');
  await page.getByRole('button', {name: 'Request reset link', exact: true}).click();
  await page.getByRole('status').filter({hasText: 'Request sent.'}).waitFor();
  await page.goto('http://127.0.0.1:5214/app?fixture=signedout&reset=fixture-reset-token');
  await page.getByRole('heading', {name: 'Choose a new password', exact: true}).waitFor();
  await page.locator('input[name="password"]').fill('correct-password-123');
  await page.locator('input[name="again"]').fill('different-password-456');
  await page.getByRole('button', {name: 'Save new password', exact: true}).click();
  await page.getByRole('alert').filter({hasText: 'The two passwords are different.'}).waitFor();
  console.log('Password reset fixture flow passed at 375px');
} finally {
  await browser.close();
}
