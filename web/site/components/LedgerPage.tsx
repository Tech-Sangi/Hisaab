import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { css } from './cssom';

type Lang = 'en' | 'ne';

const DEVANAGARI = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const toNepali = (s: string | number) => String(s).replace(/\d/g, d => DEVANAGARI[Number(d)]);

/* Lakh/crore grouping (1,00,000), in Devanagari digits when the page is in Nepali. */
const money = (n: number, lang: Lang) => {
  const s = n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return lang === 'ne' ? 'रु. ' + toNepali(s) : 'Rs. ' + s;
};

const BS_MONTHS = { en: 'Poush', ne: 'पुष' };

type BillExample = {
  customer: Record<Lang, string>;
  items: Array<{ name: Record<Lang, string>; price: number; cost: number; qty: number }>;
  cash: boolean;
  /* Day of Poush 2083 and the same day in AD. shortcut: fixed pairs for three demo bills, use the app's BS calendar if dates become dynamic. */
  bsDay: number;
  ad: string;
};

const EXAMPLES: BillExample[] = [
  {
    customer: { en: 'Walk-in customer', ne: 'दैनिक ग्राहक' },
    items: [
      { name: { en: 'Basmati rice, 25 kg bag', ne: 'बासमती चामल, २५ केजी बोरा' }, price: 2150, cost: 1700, qty: 2 },
      { name: { en: 'Sunflower oil, 1 litre', ne: 'सूर्यमुखी तेल, १ लिटर' }, price: 285, cost: 205, qty: 3 },
      { name: { en: 'Masoor dal, 1 kg', ne: 'मसुरो दाल, १ केजी' }, price: 185, cost: 145, qty: 5 },
    ],
    cash: true,
    bsDay: 3,
    ad: '18/12/2026',
  },
  {
    customer: { en: 'Himalaya Traders, Birgunj', ne: 'हिमालय ट्रेडर्स, वीरगञ्ज' },
    items: [
      { name: { en: 'Basmati rice, 25 kg bag', ne: 'बासमती चामल, २५ केजी बोरा' }, price: 2100, cost: 1680, qty: 50 },
      { name: { en: 'Sunflower oil, 15 kg tin', ne: 'सूर्यमुखी तेल, १५ केजी टिन' }, price: 3800, cost: 3100, qty: 20 },
    ],
    cash: false,
    bsDay: 2,
    ad: '17/12/2026',
  },
  {
    customer: { en: 'Kathmandu Press', ne: 'काठमाडौँ प्रेस' },
    items: [
      { name: { en: 'A4 75 gsm paper, ream', ne: 'A4 ७५ जीएसएम कागज, रिम' }, price: 650, cost: 480, qty: 5 },
      { name: { en: 'Visiting cards, 1,000', ne: 'भिजिटिङ कार्ड, १,०००' }, price: 1800, cost: 950, qty: 2 },
      { name: { en: 'Black ink cartridge', ne: 'कालो मसी कार्ट्रिज' }, price: 1100, cost: 850, qty: 3 },
    ],
    cash: true,
    bsDay: 1,
    ad: '16/12/2026',
  },
];

/* Timing of the one orchestrated moment: each ledger line is written in, then the balance stamp lands. */
const LINE_START = 250;
const LINE_GAP = 160;
const COUNT_MS = 520;

/* Counts an amount up from zero, in step with its line being written in. */
function Amount({ value, delay, lang, still }: { value: number; delay: number; lang: Lang; still: boolean }) {
  const [shown, setShown] = useState(still ? value : 0);
  useEffect(() => {
    if (still) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / COUNT_MS));
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, still]);
  return <>{money(shown, lang)}</>;
}

function LedgerPage() {
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [exampleIdx, setExampleIdx] = useState(0);
  const [lang, setLang] = useState<Lang>('en');
  const [calendar, setCalendar] = useState<'ad' | 'bs'>('bs');

  useEffect(() => {
    const el = box.current;
    if (!el || !('IntersectionObserver' in window)) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px 120px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const ex = EXAMPLES[exampleIdx];
  const sale = ex.items.reduce((s, i) => s + i.price * i.qty, 0);
  const cogs = ex.items.reduce((s, i) => s + i.cost * i.qty, 0);
  const en = lang === 'en';

  const lines = useMemo(
    () => [
      {
        account: ex.cash ? (en ? 'Cash in hand' : 'नगद') : en ? 'Owed by customer' : 'उधारो बाँकी',
        note: ex.cash ? (en ? 'Money in the drawer' : 'गल्लामा रहेको रकम') : ex.customer[lang],
        debit: sale,
        credit: 0,
      },
      {
        account: en ? 'Sales' : 'बिक्री',
        note: en ? `${ex.items.length} items on this bill` : `यो बिलमा ${toNepali(ex.items.length)} सामान`,
        debit: 0,
        credit: sale,
      },
      {
        account: en ? 'Cost of goods sold' : 'बिक्रीको लागत',
        note: en ? 'What the goods cost you' : 'सामानको खरिद मूल्य',
        debit: cogs,
        credit: 0,
      },
      { account: en ? 'Stock' : 'स्टक', note: en ? 'Leaving the shelf' : 'र्याकबाट घटेको', debit: 0, credit: cogs },
    ],
    [ex, lang, en, sale, cogs],
  );

  const debits = lines.reduce((s, l) => s + l.debit, 0);
  const credits = lines.reduce((s, l) => s + l.credit, 0);
  const balanced = debits === credits;
  const stampAt = LINE_START + lines.length * LINE_GAP + COUNT_MS;
  const bsDate = en ? `${ex.bsDay} ${BS_MONTHS.en} 2083` : `${toNepali(ex.bsDay)} ${BS_MONTHS.ne} २०८३`;
  const date = calendar === 'bs' ? bsDate : en ? ex.ad : toNepali(ex.ad);

  // The whole page renders from the start (finished), so its buttons are in the tab order and nothing shifts when
  // it mounts; the writing-in only starts once it scrolls into view.
  const play = seen && !still;

  return (
    <div ref={box} className="ledger-page" role="region" aria-label="A bill and the ledger lines Hisaab posts for it">
      {/* Keyed by bill, so "Next bill" replays the writing-in from the start. */}
      <div key={exampleIdx} className={`ledger-page__sheet${play ? ' is-writing' : ''}`}>
        <div className="ledger-page__bill">
          <div className="ledger-page__bill-title">{en ? 'Sales invoice' : 'बिक्री बिजक'}</div>
          <div className="ledger-page__bill-row">
            <span className="ledger-page__bill-label">{en ? 'Date' : 'मिति'}</span>
            <span className="ledger-page__bill-value">{date}</span>
          </div>
          <div className="ledger-page__bill-row">
            <span className="ledger-page__bill-label">{en ? 'Customer' : 'ग्राहक'}</span>
            <span className="ledger-page__bill-value">{ex.customer[lang]}</span>
          </div>
          <div className="ledger-page__bill-row">
            <span className="ledger-page__bill-label">{en ? 'Payment' : 'भुक्तानी'}</span>
            <span className="ledger-page__bill-value">
              {ex.cash ? (en ? 'Cash' : 'नगद') : en ? 'On credit' : 'उधारो'}
            </span>
          </div>
          {ex.items.map(item => (
            <div key={item.name.en} className="ledger-page__bill-row">
              <span className="ledger-page__bill-label">
                {item.name[lang]} × {en ? item.qty : toNepali(item.qty)}
              </span>
              <span className="ledger-page__bill-value">{money(item.price * item.qty, lang)}</span>
            </div>
          ))}
          <div className="ledger-page__bill-row ledger-page__bill-total">
            <span>{en ? 'Bill total' : 'जम्मा'}</span>
            <strong>{money(sale, lang)}</strong>
          </div>
        </div>

        <div className="ledger-page__ledger">
          <div className="ledger-page__ledger-title">{en ? 'Posted to the books' : 'खातामा चढेको'}</div>
          <table className="ledger-page__ledger-table">
            <caption className="sr-only">{en ? 'Double-entry lines for this bill' : 'यो बिलको दोहोरो लेखा'}</caption>
            <thead>
              <tr>
                <th scope="col">{en ? 'Account' : 'खाता'}</th>
                <th scope="col" className="n">
                  {en ? 'Debit' : 'डेबिट'}
                </th>
                <th scope="col" className="n">
                  {en ? 'Credit' : 'क्रेडिट'}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => {
                const delay = LINE_START + i * LINE_GAP;
                return (
                  <tr key={i} ref={css({ animationDelay: `${delay}ms` })}>
                    <td className={line.credit ? 'cr' : ''}>
                      {line.account}
                      <small>{line.note}</small>
                    </td>
                    <td className="n">
                      {line.debit ? <Amount value={line.debit} delay={delay} lang={lang} still={!play} /> : ''}
                    </td>
                    <td className="n">
                      {line.credit ? <Amount value={line.credit} delay={delay} lang={lang} still={!play} /> : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{en ? 'Total' : 'जम्मा'}</th>
                <td className="n">{money(debits, lang)}</td>
                <td className="n">{money(credits, lang)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="ledger-page__outcome">
            <p className="ledger-page__note">
              {en ? 'Profit on this sale: ' : 'यो बिक्रीको नाफा: '}
              <strong>{money(sale - cogs, lang)}</strong>
              {en ? ', known the moment it is posted.' : ', बिल काट्नासाथ थाहा।'}
            </p>
            <p
              className={`ledger-page__stamp${balanced ? '' : ' is-off'}`}
              role="status"
              ref={css({ animationDelay: `${stampAt}ms` })}
            >
              <span className="ledger-page__stamp-word" lang="ne">
                {balanced ? 'सन्तुलित' : 'असन्तुलित'}
              </span>
              <span className="ledger-page__stamp-line">
                {balanced ? 'Debits equal credits' : 'Debits and credits differ'}
              </span>
              <span className="ledger-page__stamp-line">{bsDate}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="ledger-page__controls" role="group" aria-label="Try the demo">
        <button
          type="button"
          className="ledger-page__control"
          onClick={() => setLang(l => (l === 'en' ? 'ne' : 'en'))}
          lang={en ? 'ne' : 'en'}
        >
          {en ? 'नेपालीमा हेर्नुहोस्' : 'Show in English'}
        </button>
        <button
          type="button"
          className="ledger-page__control"
          onClick={() => setCalendar(c => (c === 'bs' ? 'ad' : 'bs'))}
        >
          {calendar === 'bs' ? (en ? 'Show AD date' : 'AD मिति') : en ? 'Show BS date' : 'BS मिति'}
        </button>
        <button
          type="button"
          className="ledger-page__control ledger-page__control--primary"
          onClick={() => setExampleIdx(i => (i + 1) % EXAMPLES.length)}
        >
          {en
            ? `Next bill (${exampleIdx + 1} of ${EXAMPLES.length})`
            : `अर्को बिल (${toNepali(exampleIdx + 1)}/${toNepali(EXAMPLES.length)})`}
        </button>
      </div>
    </div>
  );
}

export default LedgerPage;
