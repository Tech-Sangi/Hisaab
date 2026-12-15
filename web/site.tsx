/*
 * Public pages: landing (/), features (/features) and one page per feature (/features/:slug).
 * Loaded lazily, so people who are already signed in never download it for the dashboard.
 *
 * Design plan (CLAUDE.md, steps 1–3)
 * 1. Product: bookkeeping, billing, stock and job orders for small traders and print/production shops in Nepal.
 *    Reader: an owner deciding whether Hisaab fits their shop, usually on a phone, sometimes at the office desk.
 *    Job of these pages: show what Hisaab does for their day, then send them to sign in.
 * 2. Their world: the red bahi-khata ledger, the double rule under a final total, carbon bill books,
 *    lakh grouping (Rs. 5,77,080), BS dates (Mangsir, Poush), counting sacks in the godown, chasing dues by phone.
 * 3. Colour and type are the app's own (style.css variables, Plus Jakarta Sans + Anek Devanagari), so the site
 *    and the product read as one thing, and dark mode carries over. Lime is used only for the main action.
 *    Signature: the live bill-to-ledger demo with the double rule under balanced totals. Everything else is
 *    real screenshots of the demo company and plain text: no stats rows, logo rows, testimonials or glows.
 *    Layout: left-aligned text, screenshots large; features are alternating text/screen rows, not a card grid.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import './site.css';

type Feature = {
  slug: string;
  name: string;
  short: string;
  headline: string;
  lede: string;
  image: string;
  alt: string;
  wide?: boolean;
  points: [string, string][];
  steps?: string[];
  note?: string;
};

export const FEATURES: Feature[] = [
  {
    slug: 'billing',
    name: 'Sales and billing',
    short: 'Quotations, invoices, cash sales and returns, with a PDF bill in English and Nepali.',
    headline: 'Make a bill in a minute, at the counter or on the road.',
    lede: 'Start from a quotation or go straight to an invoice. Hisaab works out the totals, posts the sale to your books and gives you a bill to print or send.',
    image: 'sale',
    alt: 'A sales invoice for Annapurna Stores with three product lines, quantities, rates and the invoice total.',
    points: [
      [
        'Quotation to invoice',
        'Turn an accepted quotation into an invoice without typing it again. Advances paid against the quotation are carried over.',
      ],
      [
        'Cash or credit',
        'Record a walk-in cash sale or a credit sale with its due date. Credit terms come from the customer’s record.',
      ],
      [
        'Drafts that survive',
        'A bill you are writing is kept on the device. If the connection drops, nothing is lost.',
      ],
      [
        'Returns done right',
        'A return points back to the original invoice, so stock and the customer’s balance go back to exactly where they were.',
      ],
      ['Bills people can read', 'Printable PDF bills in English and Nepali, numbered in your fiscal year.'],
    ],
  },
  {
    slug: 'stock',
    name: 'Stock and warehouses',
    short: 'Know what you have, where it is and what it cost, in every godown.',
    headline: 'The right stock, in the right place, at the right cost.',
    lede: 'Every sale and every delivery moves stock automatically. Hisaab values it at moving average cost and tells you what to reorder before the shelf is empty.',
    image: 'inventory',
    alt: 'The inventory screen: six products, two below reorder level, stock worth Rs. 7,32,610 across two warehouses.',
    points: [
      ['Reorder alerts', 'Set a reorder level per product. Items closest to running out are listed first.'],
      ['Several warehouses', 'Keep separate stock in each godown and move it between them with a transfer.'],
      ['Packs and loose', 'Sell by the bag, the bottle or the kilo. Decimal quantities and pack sizes are supported.'],
      ['Real cost', 'Moving average cost means the profit on each sale is known the moment you make it.'],
      ['Counts and corrections', 'Record opening stock and adjustments after a count, each with its reason.'],
    ],
  },
  {
    slug: 'purchases',
    name: 'Purchases and suppliers',
    short: 'Purchase orders, goods received and supplier bills that match.',
    headline: 'Order, receive and pay, without losing track of a single sack.',
    lede: 'Raise a purchase order, receive the goods against it, then record the supplier’s bill. Stock goes up when the goods arrive, and what you owe goes up when the bill comes.',
    image: 'receipt',
    alt: 'A goods receipt from Nepal Agro Suppliers, listing products received into the Kathmandu warehouse.',
    points: [
      ['Purchase orders', 'Send suppliers a clear order and keep it on file.'],
      ['Goods received', 'Receive full or part deliveries against the order, into the warehouse they arrived at.'],
      ['Supplier bills', 'Bill a delivery once. Hisaab stops the same goods being billed twice.'],
      ['Expenses', 'Rent, transport, salaries and other costs are recorded with the account they belong to.'],
      ['What you owe', 'Supplier balances and payables aging show who to pay and when.'],
    ],
  },
  {
    slug: 'collections',
    name: 'Dues and collections',
    short: 'See who owes you, how late they are, and collect part payments.',
    headline: 'Know exactly who to call today.',
    lede: 'Unpaid bills are sorted by how late they are, with the total overdue on the first screen you open. Record a payment and it settles the right invoices.',
    image: 'collect',
    alt: 'The Collect first list: unpaid invoices from Annapurna Stores, Newa Supermarket and others, each with days late.',
    points: [
      ['Collect first', 'The oldest unpaid bills come first, with how many days late each one is.'],
      ['Part payments', 'Take a part payment and apply it to one invoice or several. Advances are kept until used.'],
      ['Customer statements', 'A running statement for each customer or supplier, ready to print or send.'],
      ['Aging', 'Receivables and payables grouped by 30, 60 and 90 days.'],
      ['Cash, QR or cheque', 'Record how each payment came in, so the drawer and the bank both reconcile.'],
    ],
  },
  {
    slug: 'jobs',
    name: 'Job orders',
    short: 'Track print and production orders from received to handed over.',
    headline: 'Every order on one board, from received to picked up.',
    lede: 'For shops that make to order, such as printing presses and workshops. Each job moves through its stages on one board, and its bill and payments stay attached.',
    image: 'jobs',
    alt: 'The Jobs board with columns Received, Designing, In production and Ready for pickup, and order cards in each.',
    points: [
      ['Stages you can see', 'Received, designing, in production, ready for pickup and delivered.'],
      ['One click to move', 'Move a job to the next stage from its card.'],
      ['Money attached', 'Each card shows the order value and what is still due.'],
      ['Advance first', 'Take an advance when the order comes in; it is set against the final bill.'],
    ],
    steps: [
      'Open the quotation or invoice for the order and start tracking it as a job.',
      'Move it through designing and production on the board.',
      'Mark it ready for pickup, then delivered when the customer collects it.',
    ],
  },
  {
    slug: 'reports',
    name: 'Reports and accounts',
    short: 'Profit and loss, balance sheet and trial balance that always agree.',
    headline: 'Figures you can hand to your accountant.',
    lede: 'Every report is built from what you posted, so nothing has to be added up by hand. Open any figure to see the transactions behind it.',
    image: 'reports',
    alt: 'The profit and loss report for Himalaya Trading Co. with a chart of how sales became profit.',
    points: [
      [
        'The full set',
        'Profit and loss, balance sheet, trial balance, cash flow, aging, stock value and product margins.',
      ],
      [
        'Double entry, done for you',
        'Every bill posts balanced ledger lines. You never write a journal unless you want to.',
      ],
      ['Export and print', 'CSV for your accountant’s spreadsheet, or print straight from the screen.'],
      ['Period locks', 'Close a month or a year so finished figures can’t change by accident.'],
    ],
  },
  {
    slug: 'nepali',
    name: 'Nepali and BS dates',
    short: 'Work in English or नेपाली, with Bikram Sambat dates and Nepal’s fiscal year.',
    headline: 'Built for how Nepal keeps accounts.',
    lede: 'Switch the whole app between English and Nepali, and between AD and BS dates, at any moment. The fiscal year runs from Shrawan to Asar, and amounts are grouped in lakhs.',
    image: 'phone-overview',
    wide: false,
    alt: 'Hisaab on a phone: the overview screen with cash and bank, money to collect and the bottom navigation bar.',
    points: [
      ['Two languages', 'Menus and everyday screens in English and Nepali; bills print in both.'],
      ['BS or AD', 'Enter and read dates in Bikram Sambat or AD, whichever your staff prefer.'],
      ['Nepal’s fiscal year', 'Numbering and reports follow the year from 1 Shrawan.'],
      ['Lakh grouping', 'Rs. 5,77,080, the way it is written in the bahi-khata.'],
      ['Made for phones', 'A bottom tab bar and large touch targets for staff at the counter.'],
    ],
  },
  {
    slug: 'team',
    name: 'Team and control',
    short: 'Five roles, locked periods and a history of every change.',
    headline: 'Give each person the access their job needs, and no more.',
    lede: 'Owners add staff and choose their role. Every action is recorded, posted entries can’t be edited or deleted, and each company’s books are kept apart.',
    image: 'team',
    alt: 'Team settings: the owner, Aarav Shrestha, and a form to add a team member with a role such as Accountant.',
    points: [
      ['Five roles', 'Owner, Accountant, Sales, Warehouse and Viewer, each with its own screens.'],
      [
        'Records that stay honest',
        'A posted entry can’t be changed. Mistakes are corrected with a reversal that points back to the original.',
      ],
      ['History of every change', 'See who did what and when.'],
      ['Leaving staff', 'Deactivate an account and it is signed out on every device at once.'],
      ['Safe sign-in', 'Rate-limited sign-in, password reset by email and secure sessions.'],
    ],
  },
];

const byslug = (slug?: string) => FEATURES.find(f => f.slug === slug);

function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
function useTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
}

function SiteNav({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <header className="site-top">
      <div className="site-wrap site-top-row">
        <Link to="/" className="site-brand" aria-label="Hisaab home">
          <img src="/hisaab.svg" alt="" width="34" height="34" />
          <span>
            hisaab<span className="brand-period">.</span>
          </span>
        </Link>
        <button
          className="site-menu-button"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
          <span className="sr-only">Menu</span>
        </button>
        <nav id="site-nav" className={`site-nav${open ? ' open' : ''}`} aria-label="Site">
          <NavLink to="/features" end>
            Features
          </NavLink>
          <NavLink to="/features/billing">Billing</NavLink>
          <NavLink to="/features/stock">Stock</NavLink>
          <NavLink to="/features/jobs">Job orders</NavLink>
          <NavLink to="/features/reports">Reports</NavLink>
          {signedIn ? (
            <Link className="site-cta" to="/">
              Open dashboard
            </Link>
          ) : (
            <Link className="site-cta" to="/login">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="site-wrap site-foot-grid">
        <div>
          <Link to="/" className="site-brand" aria-label="Hisaab home">
            <img src="/hisaab.svg" alt="" width="30" height="30" />
            <span>
              hisaab<span className="brand-period">.</span>
            </span>
          </Link>
          <p>Your business, in balance.</p>
          <p lang="ne">व्यवसायको स्पष्ट हिसाब।</p>
        </div>
        <nav aria-label="Features">
          {FEATURES.map(f => (
            <Link key={f.slug} to={`/features/${f.slug}`}>
              {f.name}
            </Link>
          ))}
        </nav>
        <div className="site-foot-end">
          <Link to="/login">Sign in</Link>
          <span>© 2026 Tech Sangi</span>
        </div>
      </div>
    </footer>
  );
}

function Page({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  useTop();
  return (
    <div className="site">
      <a className="skip-link" href="#site-main">
        Skip to content
      </a>
      <SiteNav signedIn={signedIn} />
      <main id="site-main">{children}</main>
      <SiteFooter />
    </div>
  );
}

function Shot({ src, alt, eager, className = '' }: { src: string; alt: string; eager?: boolean; className?: string }) {
  return (
    <img
      className={`site-shot ${className}`}
      src={`/site/${src}.webp`}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

/* Rupees the Nepali way: 577080 -> "5,77,080.00". */
const rs = (n: number) => 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ITEMS = [
  { name: 'Basmati rice, 25 kg bag', price: 2150, cost: 1700 },
  { name: 'Sunflower oil, 1 litre', price: 285, cost: 205 },
  { name: 'Masoor dal, 1 kg', price: 185, cost: 145 },
];

/* The signature: a bill on the left, the ledger lines Hisaab posts for it on the right. */
function LedgerDemo() {
  const [item, setItem] = useState(0);
  const [qty, setQty] = useState(12);
  const [cash, setCash] = useState(false);
  const it = ITEMS[item];
  const q = Math.max(1, Math.min(999, Math.floor(qty) || 1));
  const sale = it.price * q,
    cogs = it.cost * q;
  const lines: [string, string, number, number][] = [
    [cash ? 'Cash in hand' : 'Accounts receivable', cash ? 'Money in the drawer' : 'Owed by the customer', sale, 0],
    ['Sales', `${it.name} × ${q}`, 0, sale],
    ['Cost of goods sold', 'What the goods cost you', cogs, 0],
    ['Inventory', 'Stock leaving the shelf', 0, cogs],
  ];
  return (
    <div className="ledger-demo">
      <form className="ledger-bill" onSubmit={e => e.preventDefault()} aria-label="Example bill">
        <h3>Sales invoice</h3>
        <label className="site-field">
          <span>Item</span>
          <select value={item} onChange={e => setItem(Number(e.target.value))}>
            {ITEMS.map((x, i) => (
              <option key={x.name} value={i}>
                {x.name} · {rs(x.price).replace('.00', '')}
              </option>
            ))}
          </select>
        </label>
        <label className="site-field">
          <span>Quantity</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={qty}
            onChange={e => setQty(Number(e.target.value))}
          />
        </label>
        <fieldset className="site-field">
          <legend>Customer pays</legend>
          <div className="ledger-seg">
            <label>
              <input type="radio" name="pay" checked={!cash} onChange={() => setCash(false)} /> On credit
            </label>
            <label>
              <input type="radio" name="pay" checked={cash} onChange={() => setCash(true)} /> In cash
            </label>
          </div>
        </fieldset>
        <p className="ledger-billtotal">
          <span>Bill total</span>
          <strong>{rs(sale)}</strong>
        </p>
      </form>
      <div className="ledger-book" aria-live="polite">
        <h3>What Hisaab posts</h3>
        <table>
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col" className="n">
                Debit
              </th>
              <th scope="col" className="n">
                Credit
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([a, note, d, c]) => (
              <tr key={a}>
                <td className={c ? 'cr' : ''}>
                  {a}
                  <small>{note}</small>
                </td>
                <td className="n">{d ? rs(d) : ''}</td>
                <td className="n">{c ? rs(c) : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td className="n">
                <span>{rs(sale + cogs)}</span>
              </td>
              <td className="n">
                <span>{rs(sale + cogs)}</span>
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="ledger-ok">
          <b>Balanced</b> Debits equal credits, so your books stay square.
        </p>
        <p className="ledger-note">
          Profit on this sale: <strong>{rs(sale - cogs)}</strong>, known the moment it is posted. Prices and costs are
          examples.
        </p>
      </div>
    </div>
  );
}

function FeatureList() {
  return (
    <ul className="feature-list">
      {FEATURES.map(f => (
        <li key={f.slug}>
          <Link to={`/features/${f.slug}`}>
            <strong>{f.name}</strong>
            <span>{f.short}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Closing({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="site-close">
      <div className="site-wrap">
        <h2>Open your books.</h2>
        <p>
          {signedIn
            ? 'You are signed in. Your dashboard is one click away.'
            : 'Already have a workspace? Sign in to pick up where you left off. New businesses are set up by the Tech Sangi team.'}
        </p>
        {signedIn ? (
          <Link className="site-button primary" to="/">
            Open dashboard
          </Link>
        ) : (
          <Link className="site-button primary" to="/login">
            Sign in to Hisaab
          </Link>
        )}
      </div>
    </section>
  );
}

export function Landing({ signedIn }: { signedIn: boolean }) {
  useTitle('Hisaab: billing, stock and accounts for Nepali businesses');
  const day = useMemo(
    () => [
      {
        f: byslug('collections')!,
        title: 'Morning: chase the right dues',
        text: 'The first screen shows how much is overdue and who owes it, oldest first. No more flipping through the bahi-khata.',
      },
      {
        f: byslug('billing')!,
        img: 'sale-posted',
        title: 'At the counter: bill in a minute',
        text: 'Pick the customer and items, and Hisaab totals the bill, takes the stock off the shelf and posts the sale.',
      },
      {
        f: byslug('stock')!,
        title: 'In the godown: know before you run out',
        text: 'Products below their reorder level are listed first, in every warehouse, valued at what they really cost.',
      },
      {
        f: byslug('reports')!,
        title: 'Month end: hand over the figures',
        text: 'Profit and loss, balance sheet and trial balance are ready, and they agree with each other because they come from the same books.',
      },
    ],
    [],
  );
  return (
    <Page signedIn={signedIn}>
      <section className="site-hero">
        <div className="site-wrap site-hero-grid">
          <div className="site-hero-text">
            <h1>Every sale, every rupee, every sack of stock. One book.</h1>
            <p className="site-lede">
              Hisaab is billing, stock and accounting for shops, wholesalers and print shops in Nepal. You make the
              bill; it keeps the double-entry books, in English or <span lang="ne">नेपाली</span>, with BS dates.
            </p>
            <div className="site-actions">
              {signedIn ? (
                <Link className="site-button primary" to="/">
                  Open dashboard
                </Link>
              ) : (
                <Link className="site-button primary" to="/login">
                  Sign in
                </Link>
              )}
              <Link className="site-button" to="/features">
                See all features
              </Link>
            </div>
          </div>
          <div className="site-hero-media">
            <Shot
              src="overview"
              eager
              alt="The Hisaab overview for the sample company Himalaya Trading Co.: cash and bank Rs. 5,77,080, Rs. 2,30,075 to collect, and charts of cash over 90 days."
            />
            <Shot src="phone-sale" eager className="site-hero-phone" alt="Making a sales invoice on a phone." />
          </div>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <h2>A trading day, without the notebook</h2>
          <p className="site-intro">What changes when the books keep themselves.</p>
          <div className="site-day">
            {day.map((d, i) => (
              <article key={d.f.slug} className={`site-row${i % 2 ? ' flip' : ''}`}>
                <div>
                  <h3>{d.title}</h3>
                  <p>{d.text}</p>
                  <Link to={`/features/${d.f.slug}`} className="site-more">
                    More about {d.f.name.toLowerCase()}
                  </Link>
                </div>
                <Shot
                  src={'img' in d && d.img ? d.img : d.f.image}
                  alt={
                    'img' in d && d.img ? 'A posted sales invoice with its lines, totals and payment status.' : d.f.alt
                  }
                />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="site-section site-ledger" id="books">
        <div className="site-wrap">
          <h2>You write the bill. Hisaab writes the books.</h2>
          <p className="site-intro">
            Every bill becomes balanced ledger lines, the way an accountant would write them. Change the bill below and
            watch the books follow.
          </p>
          <LedgerDemo />
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div>
            <h2>Everything a trading business records</h2>
            <p className="site-intro">
              One set of books per company, from the first quotation to the year-end balance sheet.
            </p>
            <Link className="site-button" to="/features">
              Compare every feature
            </Link>
          </div>
          <FeatureList />
        </div>
      </section>

      <section className="site-section site-nepali">
        <div className="site-wrap site-split">
          <div>
            <p lang="ne" className="site-ne-big">
              हरेक कारोबारको हिसाब।
            </p>
            <h2>Speaks your language, counts your calendar.</h2>
            <p>
              Switch between English and Nepali and between BS and AD at any moment. The fiscal year starts on 1
              Shrawan, and rupees are grouped in lakhs, just as in the bahi-khata.
            </p>
            <Link to="/features/nepali" className="site-more">
              How Nepali and BS dates work
            </Link>
          </div>
          <dl className="site-facts">
            <div>
              <dt>Date</dt>
              <dd>
                २२ मंसिर २०८३ <small>or 8 Dec 2026</small>
              </dd>
            </div>
            <div>
              <dt>Fiscal year</dt>
              <dd>
                2083/84 <small>Shrawan to Asar</small>
              </dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd>
                Rs. 5,77,080.00 <small>lakh grouping</small>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <h2>Records that stay honest</h2>
          <p className="site-intro">
            The rules a good bookkeeper follows, enforced by the system rather than by memory.
          </p>
          <ul className="site-rules">
            <li>
              <strong>Posted means final.</strong> A posted bill can’t be edited or deleted. A correction is a new entry
              that points back to it.
            </li>
            <li>
              <strong>Books always balance.</strong> The database refuses any entry whose debits and credits don’t
              match.
            </li>
            <li>
              <strong>Each company stands alone.</strong> No one can see another business’s records.
            </li>
            <li>
              <strong>Every change has a name on it.</strong> Who did what, and when, is recorded.
            </li>
            <li>
              <strong>Backed up every night.</strong> Encrypted copies are made daily and test-restored.
            </li>
          </ul>
        </div>
      </section>

      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function FeaturesIndex({ signedIn }: { signedIn: boolean }) {
  useTitle('Features · Hisaab');
  return (
    <Page signedIn={signedIn}>
      <section className="site-section site-page-head">
        <div className="site-wrap">
          <h1>Features</h1>
          <p className="site-lede">
            Eight parts of one system. Each one posts to the same books, so a sale, its stock and its payment always
            agree.
          </p>
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap site-index">
          {FEATURES.map(f => (
            <Link key={f.slug} to={`/features/${f.slug}`} className="site-index-item">
              <Shot src={f.image} alt="" className={f.wide === false ? 'tall' : ''} />
              <div>
                <h2>{f.name}</h2>
                <p>{f.short}</p>
                <span className="site-more">Read more</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function FeaturePage({ signedIn }: { signedIn: boolean }) {
  const { slug } = useParams();
  const f = byslug(slug);
  useTitle(f ? `${f.name} · Hisaab` : 'Feature not found · Hisaab');
  if (!f)
    return (
      <Page signedIn={signedIn}>
        <section className="site-section site-page-head">
          <div className="site-wrap">
            <h1>That feature page doesn’t exist</h1>
            <p className="site-lede">
              <Link to="/features">See all features</Link>
            </p>
          </div>
        </section>
      </Page>
    );
  const i = FEATURES.indexOf(f);
  const next = FEATURES[(i + 1) % FEATURES.length];
  return (
    <Page signedIn={signedIn}>
      <section className="site-section site-page-head">
        <div className="site-wrap site-feature-head">
          <div>
            <nav aria-label="Breadcrumb" className="site-crumbs">
              <Link to="/features">Features</Link> <span aria-hidden="true">/</span>{' '}
              <span aria-current="page">{f.name}</span>
            </nav>
            <h1>{f.headline}</h1>
            <p className="site-lede">{f.lede}</p>
            {signedIn ? (
              <Link className="site-button primary" to="/">
                Open dashboard
              </Link>
            ) : (
              <Link className="site-button primary" to="/login">
                Sign in
              </Link>
            )}
          </div>
          <Shot src={f.image} alt={f.alt} eager className={f.wide === false ? 'tall' : ''} />
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap">
          <h2>What you can do</h2>
          <dl className="site-points">
            {f.points.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
          {f.steps && (
            <>
              <h2 className="site-steps-title">How a job moves</h2>
              <ol className="site-steps">
                {f.steps.map(s => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </>
          )}
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap site-next">
          <p>
            Next: <Link to={`/features/${next.slug}`}>{next.name}</Link>,{' '}
            {next.short.charAt(0).toLowerCase() + next.short.slice(1)}
          </p>
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}
