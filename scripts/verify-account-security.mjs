import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startMobileFixture } from './mobile-fixture.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
for (const variable of ['DATABASE_URL', 'DIRECT_URL']) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/chesstrace_r11_ui');
}
const output = process.env.SECURITY_EVIDENCE || '/tmp/chesstrace-security';
await mkdir(output, { recursive: true });
const frontend = await startMobileFixture({ apiPort: 0, visionPort: 0 });
process.env.CORS_ORIGIN = frontend.origin;
process.env.JWT_SECRET = randomUUID();
const app = require('../api-server/src/index.js');
const prisma = require('../api-server/src/db.js');
const server = app.listen(5001, 'localhost');
await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
const browser = await chromium.launch();
const api = 'http://localhost:5001';
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390, reducedMotion: 'reduce' });
    page.setDefaultTimeout(15000);
    const email = `security-ui-${randomUUID()}@example.test`;
    const password = 'Initial synthetic passphrase';
    const newPassword = 'Recovered synthetic passphrase';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const token = () => page.evaluate(() => localStorage.getItem('token'));
    const summary = bearer => fetch(api + '/api/users/me/summary', { headers: { Authorization: `Bearer ${bearer}` } });
    async function capture(name, mask = []) {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: `${output}/${width}-${name}.png`, mask });
    }
    await page.goto(frontend.origin + '/auth?mode=register');
    await page.getByLabel('Display name').fill('Security test');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign up' }).click();
    await page.waitForURL('**/dashboard');
    const initial = await token();
    await page.goto(frontend.origin + '/settings');
    const security = page.getByRole('region', { name: 'Account security' });
    await security.getByText('No recovery code is configured.').waitFor();
    await security.getByLabel('Current password').fill(password);
    await security.getByRole('button', { name: 'Generate recovery code' }).click();
    const displayed = security.getByLabel('Recovery code', { exact: true });
    await displayed.waitFor();
    const code = (await displayed.textContent()).trim();
    assert.match(code, /^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
    assert.ok(!await page.evaluate(value => Object.values(localStorage).some(text => text.includes(value)), code));
    await capture('recovery-code', [displayed]);
    await security.getByRole('button', { name: 'Done' }).click();
    assert.equal(await displayed.count(), 0);
    // Simulate a fresh signed-out browser, leaving the previously issued
    // token available only in the test process to verify revocation.
    await page.evaluate(() => { localStorage.removeItem('token'); localStorage.removeItem('user'); });
    await page.goto(frontend.origin + '/auth');
    await page.getByRole('link', { name: 'Recover with a saved code' }).click();
    await page.getByLabel('Account email').fill(email);
    await page.getByLabel('Recovery code', { exact: true }).fill('00000000-00000000-00000000-00000000');
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password').fill(newPassword);
    await page.getByRole('button', { name: 'Reset password' }).click();
    await page.getByRole('alert').getByText(/email or recovery code is incorrect/).waitFor();
    await capture('recovery-error', [page.getByLabel('Recovery code')]);
    await page.getByLabel('Recovery code', { exact: true }).fill(code);
    await capture('recover', [page.getByLabel('Recovery code')]);
    await page.getByRole('button', { name: 'Reset password' }).click();
    await page.getByText('Password reset. Sign in with your new password.').waitFor();
    assert.equal((await summary(initial)).status, 401);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
    await page.waitForURL('**/dashboard');
    await page.goto(frontend.origin + '/settings');
    await security.getByText('No recovery code is configured.').waitFor();
    const current = await token();
    await security.getByLabel('Current password').fill(newPassword);
    await security.getByRole('button', { name: 'Sign out all devices' }).click();
    await page.getByText('All sessions signed out. Sign in again.').waitFor();
    assert.equal(await token(), null);
    assert.equal((await summary(current)).status, 401);
    await capture('all-sessions-revoked');
    assert.deepEqual(errors, []);
    console.log('PASS', width, 'signup, generate, invalid and valid recovery, old-token rejection and global sign-out');
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  frontend.close();
  await prisma.$disconnect();
}
