/*
 * Nepal-specific capabilities, shown rather than listed: the interactive LedgerPage lets the visitor switch the
 * bill to Nepali digits, flip BS/AD dates and see lakh grouping, then watch the books balance with a chhap.
 */
import LedgerPage from './LedgerPage';

const POINTS: [string, string][] = [
  ['Bikram Sambat or AD', 'Enter and read dates in either calendar; switch at any moment.'],
  ['नेपाली or English', 'Menus, everyday screens and printed bills in both languages.'],
  ['Nepal’s fiscal year', 'Numbering and reports run from 1 Shrawan to the end of Asar.'],
  ['Lakh grouping', 'Rs. 1,81,000.00, the way it is written in the bahi-khata.'],
];

export function LocalizedAccountingPreview() {
  return (
    <section className="site-section loc" aria-labelledby="loc-heading">
      <div className="site-wrap loc-grid">
        <div className="loc-copy">
          <h2 id="loc-heading">Built the way Nepal keeps accounts</h2>
          <p>Try it: switch the bill to Nepali, flip the date to AD, or pick the next bill.</p>
          <dl>
            {POINTS.map(([t, d]) => (
              <div key={t}>
                <dt lang={t.startsWith('नेपाली') ? 'ne' : undefined}>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
        <LedgerPage />
      </div>
    </section>
  );
}
