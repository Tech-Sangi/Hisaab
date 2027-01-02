import { Link } from 'react-router-dom';
import { COMPANY, LAST_UPDATED } from './content';
import { Page, PageHead, usePageMeta } from './layout';

/* Drafts written to match what the app actually stores and does. Review before relying on them. */

const updated = new Date(LAST_UPDATED + 'T00:00:00').toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function Privacy({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/privacy');
  return (
    <Page signedIn={signedIn}>
      <PageHead title="Privacy policy" lede={`Last updated ${updated}`} />
      <section className="site-section site-tight">
        <div className="site-wrap site-prose site-legal">
          <p>
            This policy explains what Hisaab, run by {COMPANY.name}, keeps about you and your business, why, and what
            you can do about it. We have written it in plain language; if anything is unclear,{' '}
            <Link to="/contact">contact us</Link>.
          </p>
          <h2>What we keep</h2>
          <ul>
            <li>
              <strong>Your account:</strong> your name, email address, role and a one-way hash of your password. We
              never see or store your password itself.
            </li>
            <li>
              <strong>Your company’s books:</strong> the records you and your team enter: products, stock, bills,
              payments, journals, and your customers’ and suppliers’ names, phone numbers, addresses and balances.
            </li>
            <li>
              <strong>An audit trail:</strong> who made each change and when, so your records can be trusted.
            </li>
            <li>
              <strong>Technical logs:</strong> request times, errors and IP addresses, kept for a short period to keep
              the service running and to stop abuse.
            </li>
          </ul>
          <h2>What we use it for</h2>
          <p>
            Only to run Hisaab for you: to show your records, produce your reports and bills, keep your data safe, and
            help you when you ask for support. We do not sell your data, show you advertising or use your records to
            train AI models.
          </p>
          <h2>Your customers’ details</h2>
          <p>
            Phone numbers and email addresses of your customers and suppliers are kept for your records only. Hisaab
            does not message them. You are responsible for having a fair reason to record them.
          </p>
          <h2>Email</h2>
          <p>We only send email to you for password resets. No newsletters or marketing.</p>
          <h2>Cookies and storage in your browser</h2>
          <ul>
            <li>
              <strong>Session cookie</strong> (HttpOnly): keeps you signed in.
            </li>
            <li>
              <strong>Signed-in hint</strong> (<code>hisaab_signed_in</code>): tells the page to open your dashboard
              instead of the home page. It contains no personal data.
            </li>
            <li>
              <strong>Local storage:</strong> your language, theme and calendar choices, and unsaved drafts, kept only
              on your device.
            </li>
          </ul>
          <p>We use no analytics, advertising or tracking cookies, and no third-party trackers.</p>
          <h2>Optional insights</h2>
          <p>
            Where AI insights are turned on, only summary figures (such as totals by month) are sent to produce them,
            never customer names or contact details.
          </p>
          <h2>Where your data is kept</h2>
          <p>
            Hisaab runs on cloud servers that may be outside Nepal. Connections are encrypted with HTTPS and the
            database is backed up every hour into encrypted backups.
          </p>
          <h2>How long we keep it</h2>
          <p>
            Your records stay as long as your company uses Hisaab. Posted accounting entries cannot be deleted inside
            the app, because books must stay complete. If you close your account, you can export your records first; we
            then delete them, apart from backups, which expire on their own schedule.
          </p>
          <h2>Your choices</h2>
          <p>
            You can see and correct your account details, export your company’s records to CSV, and ask us to close your
            account. Your company’s Owner controls who on the team can see what.
          </p>
          <h2>Changes</h2>
          <p>
            If this policy changes in a way that matters, we will update the date at the top and tell Owners inside the
            app.
          </p>
        </div>
      </section>
    </Page>
  );
}

export function Terms({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/terms');
  return (
    <Page signedIn={signedIn}>
      <PageHead title="Terms of use" lede={`Last updated ${updated}`} />
      <section className="site-section site-tight">
        <div className="site-wrap site-prose site-legal">
          <p>
            These terms apply when you or your business use Hisaab, provided by {COMPANY.name}. By using Hisaab you
            agree to them.
          </p>
          <h2>Your account</h2>
          <p>
            Your company’s Owner sets up the workspace and decides who gets access and with which role. Keep passwords
            private; you are responsible for what is done under your sign-in.
          </p>
          <h2>Your data is yours</h2>
          <p>
            You own the records you put into Hisaab. You give us permission only to store and process them to provide
            the service. You can export them at any time. See the <Link to="/privacy">privacy policy</Link>.
          </p>
          <h2>What Hisaab is and is not</h2>
          <p>
            Hisaab helps you keep accounts, stock and bills. It is{' '}
            <strong>not yet IRD-certified billing software</strong> and does not produce VAT tax invoices. It does not
            replace advice from an accountant or auditor. Check important figures before you file taxes or make
            decisions.
          </p>
          <h2>Fair use</h2>
          <p>
            Do not use Hisaab for anything illegal, try to reach other companies’ data, overload or attack the service,
            or resell it without our agreement.
          </p>
          <h2>Plans and payment</h2>
          <p>
            Prices are shown on the <Link to="/pricing">pricing page</Link>. Plans renew each month or year until
            cancelled. If payment stops, we may limit the workspace to read-only and export after a notice period.
          </p>
          <h2>Availability</h2>
          <p>
            We work to keep Hisaab running and backed up, but we cannot promise it will never be interrupted. We may
            change or improve features over time.
          </p>
          <h2>Liability</h2>
          <p>
            To the extent the law allows, {COMPANY.name} is not liable for indirect losses, such as lost profit, arising
            from use of Hisaab. Our total liability is limited to the fees you paid in the twelve months before the
            claim.
          </p>
          <h2>Ending</h2>
          <p>
            You can stop using Hisaab at any time. We may suspend accounts that break these terms, after notice where
            possible.
          </p>
          <h2>Law</h2>
          <p>These terms are governed by the laws of Nepal.</p>
          <h2>Contact</h2>
          <p>
            Questions about these terms: <a href={COMPANY.url}>techsangi.com.np</a>.
          </p>
        </div>
      </section>
    </Page>
  );
}
