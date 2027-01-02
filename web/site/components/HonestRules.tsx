/*
 * Trust, in place of testimonials (Hisaab has none to show yet): the protections the code actually enforces,
 * and the one thing it does not do. Each line is checked against the app and content.ts; keep it that way.
 */
import { Link } from 'react-router-dom';
import { FAQ } from '../content';
import { faqId } from '../company';

const RULES: [string, string][] = [
  [
    'Every entry balances',
    'Each bill posts matching debits and credits, and the database itself rejects a journal that does not balance.',
  ],
  [
    'Stock and money move together',
    'Post a sale and its stock comes off in the same step. There is no separate adjustment to forget.',
  ],
  [
    'Posted means final',
    'A posted bill can’t be edited or deleted. A mistake is corrected with a reversal that points back to the original.',
  ],
  [
    'Each person sees their part',
    'Owner, Accountant, Sales, Warehouse or Viewer, checked by the server on every request. Every change is in the history.',
  ],
  [
    'Backed up every hour',
    'Encrypted copies of the books are made every hour, and each one is test-restored to prove it works.',
  ],
  [
    'Drafts survive a dropped connection',
    'A bill you are writing is kept on the device. Posting waits for the connection, so a bill is never posted twice.',
  ],
];

export function HonestRules() {
  return (
    <section className="site-section trust" aria-labelledby="trust-heading">
      <div className="site-wrap">
        <h2 id="trust-heading">Records that stay honest</h2>
        <p className="trust-lede">
          The book you close at night is the one your accountant opens in the morning. These protections are in place
          today.
        </p>
        <dl className="trust-list">
          {RULES.map(([t, d]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
        <p className="trust-ird">
          <strong>What Hisaab does not do yet:</strong> it is not IRD-certified billing software, so VAT tax invoices
          are switched off. Use it for bookkeeping, stock, sales records and reports.{' '}
          <Link to={`/faq#${faqId(FAQ[2][0])}`}>Read the details</Link>
        </p>
      </div>
    </section>
  );
}
