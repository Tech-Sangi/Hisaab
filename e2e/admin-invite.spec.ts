import { test, expect, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';

/* Inviting people to the admin team in a real browser, and accepting for someone new and for someone who
   already has a Hisaab account. A throwaway lead admin and company are made with the admin CLI against the
   API's own database. The invitation is sent from the panel; the only shortcut is the email: the test
   gives each waiting invitation a link token it knows (only the token's SHA-256 is stored, as the API
   stores it), because the emailed link goes to the API's log, not to this test. */

test.describe.configure({ mode: 'serial' });

const PYTHON = process.env.HISAAB_PYTHON ?? 'python';
const run = randomUUID().slice(0, 8);
const lead = { email: `lead-${run}@test.invalid`, password: randomUUID() + '-Aa1' };
const existing = { email: `existing-${run}@test.invalid`, password: randomUUID() + '-Aa1', name: 'Ram Shrestha' };
const newcomer = { email: `new-${run}@test.invalid`, password: 'Invitee-' + randomUUID(), name: 'Asha Gurung' };
let leadPage: Page;
let recovery: string[] = [];

function cli(password: string, ...args: string[]) {
  return execFileSync(PYTHON, ['-m', 'api.admin', ...args], {
    env: { ...process.env, HISAAB_OWNER_PASSWORD: password },
    encoding: 'utf8',
  });
}

// Replaces the emailed token of the waiting invitation for `email` with one this test knows.
function knownLink(email: string) {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const script = [
    'import sys',
    'from sqlalchemy import update',
    'from api import models as m',
    'from api.config import settings',
    '_, factory = m.database(settings.database_url)',
    'with factory.begin() as db:',
    '    n = db.execute(update(m.PlatformAdminInvite).where(m.PlatformAdminInvite.email == sys.argv[1],',
    "        m.PlatformAdminInvite.status == 'pending').values(token_hash=sys.argv[2])).rowcount",
    '    assert n == 1, n',
  ].join('\n');
  execFileSync(PYTHON, ['-c', script, email, hash], { encoding: 'utf8' });
  return `/admin-invite#token=${token}`;
}

// RFC 6238 with SHA-1 and 30-second steps, as an authenticator app computes it.
function totp(base32: string, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of base32.replace(/=+$/, '')) bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.getByLabel('Password', { exact: true }).press('Enter');
}

async function fresh(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  return { page, errors };
}

async function invite(who: { email: string; name: string }) {
  await leadPage.getByRole('button', { name: 'Invite an admin' }).click();
  const dialog = leadPage.getByRole('dialog', { name: 'Invite an admin' });
  await dialog.getByLabel('Full name').fill(who.name);
  await dialog.getByLabel('Email').fill(who.email);
  await dialog.getByLabel('Why they need access').fill('Browser test of the invitation');
  await dialog.getByLabel('Code from your authenticator, or a recovery code').fill(recovery.pop()!);
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(dialog).toBeHidden();
  const row = leadPage.getByRole('table', { name: 'Invitations' }).getByRole('row', { name: new RegExp(who.email) });
  await expect(row).toContainText('Link works until');
}

// Adds the key to "the authenticator" and enters its code; returns the key.
async function setUpKey(page: Page) {
  await page.getByRole('button', { name: 'Set up the authenticator' }).click();
  await expect(page.getByRole('heading', { name: 'Set up the authenticator' })).toBeFocused();
  const secret = (await page.locator('.admin-secret').innerText()).replace(/\s/g, '');
  await page.getByLabel('The 6-digit code the app shows').fill(totp(secret));
  return secret;
}

// The panel's gate wants a code from the new authenticator; the next step's code, since each is used once.
async function passGate(page: Page, secret: string) {
  await expect(page.getByLabel('Authenticator code')).toBeVisible();
  await page.getByLabel('Authenticator code').fill(totp(secret, Date.now() + 30_000));
  await page.getByRole('button', { name: 'Open the admin panel' }).click();
  await expect(page.getByRole('heading', { name: 'Payments to check' })).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  cli(
    lead.password,
    'create-company',
    '--company',
    `Invite Lead ${run}`,
    '--name',
    'Lead Admin',
    '--email',
    lead.email,
  );
  cli(lead.password, 'grant-superadmin', '--email', lead.email, '--note', 'browser test');
  cli(
    existing.password,
    'create-company',
    '--company',
    `Existing ${run}`,
    '--name',
    existing.name,
    '--email',
    existing.email,
  );
  leadPage = (await fresh(browser)).page;
  await signIn(leadPage, lead);
  await expect(leadPage.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  // Changing the team needs the lead's own authenticator, so the lead sets one up first.
  await leadPage.goto('/admin');
  await expect(leadPage.getByRole('heading', { name: 'Payments to check' })).toBeVisible();
  await leadPage.keyboard.press('5');
  await leadPage.getByRole('button', { name: 'Set up an authenticator' }).click();
  const secret = (await leadPage.locator('.admin-secret').innerText()).replace(/\s/g, '');
  await leadPage.getByLabel('Then enter the 6-digit code the app shows').fill(totp(secret));
  await leadPage.keyboard.press('Enter');
  await expect(leadPage.getByText('The authenticator is on.')).toBeVisible();
  recovery = await leadPage.locator('.admin-recovery code').allInnerTexts();
  expect(recovery.length).toBeGreaterThanOrEqual(2);
  await leadPage.getByRole('button', { name: 'I have saved them' }).click();
  await leadPage.keyboard.press('6');
  await expect(leadPage.getByRole('heading', { name: 'Admin team' })).toBeVisible();
});

test.afterAll(async () => {
  await leadPage.context().close();
});

test('someone new joins from the link with a password and an authenticator', async ({ browser }) => {
  test.setTimeout(90_000);
  await invite(newcomer);
  const link = knownLink(newcomer.email);
  const { page, errors } = await fresh(browser);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Join the admin team' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe(''); // the token leaves the address bar
  await expect(page.getByText(newcomer.email)).toBeVisible();
  const secret = await setUpKey(page);
  await page.getByLabel('Choose a password').fill(newcomer.password);
  await page.getByRole('button', { name: 'Join the admin team' }).click();
  await expect(page.getByRole('heading', { name: 'You’re on the admin team' })).toBeVisible();
  await expect(page.locator('.admin-recovery code')).toHaveCount(10);

  // The link worked once (opened afresh, as from the email).
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'This invitation can’t be used' })).toBeVisible();

  // Signing in is not enough for the panel: it wants the new authenticator.
  await signIn(page, newcomer);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.goto('/admin');
  await passGate(page, secret);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('someone with an account signs in the normal way, then joins without a password here', async ({ browser }) => {
  test.setTimeout(120_000);
  await invite(existing);
  const link = knownLink(existing.email);

  // Opened in a browser signed in to a different account: they are asked to sign out first.
  const { page, errors } = await fresh(browser);
  await signIn(page, newcomer);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.goto(link);
  await expect(page.getByText('This browser is signed in to a different account.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out and continue' }).click();

  // The normal sign-in page, then back to the invitation to finish.
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email address').fill(existing.email);
  await page.getByLabel('Password', { exact: true }).fill(existing.password);
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/admin-invite$/);
  await expect(page.getByRole('heading', { name: 'Join the admin team' })).toBeVisible();
  const secret = await setUpKey(page);
  await expect(page.getByLabel(/password/i)).toHaveCount(0); // never asks for the account's password
  await page.getByRole('button', { name: 'Join the admin team' }).click();
  await expect(page.getByRole('heading', { name: 'You’re on the admin team' })).toBeVisible();
  await page.getByRole('link', { name: 'I have saved them, open the panel' }).click();
  await passGate(page, secret);

  // Nothing is left waiting in the tab: the home address is the workspace again.
  expect(await page.evaluate(() => sessionStorage.getItem('hisaab-admin-invite'))).toBeNull();
  await page.goto('/');
  await expect(page).not.toHaveURL(/admin-invite/);
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'This invitation can’t be used' })).toBeVisible();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('the lead sees both people on the team and the acceptances in the audit trail', async () => {
  await leadPage.reload();
  await leadPage.keyboard.press('6');
  await expect(leadPage.getByRole('heading', { name: 'Admin team' })).toBeVisible();
  for (const who of [newcomer, existing])
    await expect(leadPage.getByRole('row', { name: new RegExp(who.email) }).first()).toContainText('Active');
  await leadPage.keyboard.press('3');
  await expect(leadPage.getByRole('cell', { name: 'team.invite_accepted' }).first()).toBeVisible();
});
