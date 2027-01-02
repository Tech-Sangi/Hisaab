/*
 * Everything the public pages say, in one place: page titles and descriptions (also used by the
 * pre-renderer for <head>, sitemap.xml and llms.txt), features, plans and FAQ.
 * Keep claims here true to what the app does; the FAQ and features feed search engines and AI answers.
 */
import { CHAPTER_META as CHAPTERS, GUIDE_DESCRIPTION, GUIDE_TITLE, guidePath } from './guide/meta';

export const SITE_URL = 'https://hisaab.techsangi.com.np';
export const COMPANY = { name: 'Tech Sangi', url: 'https://techsangi.com.np' };
export const LAST_UPDATED = '2026-12-15';

export type Feature = {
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

export const featureBySlug = (slug?: string) => FEATURES.find(f => f.slug === slug);

/*
 * Plans. PLACEHOLDER PRICES chosen for the course project; change them here only.
 * Yearly price = 10 × monthly (two months free).
 */
export type Plan = { id: string; name: string; monthly: number | null; for: string; includes: string[]; cta: string };
export const PLANS: Plan[] = [
  {
    id: 'basic',
    name: 'Basic',
    monthly: 1500,
    for: 'A single shop getting off the paper ledger.',
    includes: [
      '1 company, 1 warehouse',
      'Up to 3 team members',
      'Sales, purchases, stock and payments',
      'All reports, CSV export and PDF bills',
      'English and Nepali, BS dates',
      'Hourly encrypted backups, test-restored',
    ],
    cta: 'Ask about Basic',
  },
  {
    id: 'pro',
    name: 'Pro',
    monthly: 3500,
    for: 'Wholesalers and print shops with staff and more than one godown.',
    includes: [
      'Everything in Basic',
      'Up to 10 team members, all five roles',
      'Unlimited warehouses and stock transfers',
      'Job orders board',
      'CSV imports for products, contacts and opening balances',
      'Insights on collections, reorders and margins',
    ],
    cta: 'Ask about Pro',
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    monthly: null,
    for: 'Groups of companies or shops with special requirements.',
    includes: [
      'Everything in Pro',
      'Several companies under one owner',
      'Help moving your existing records',
      'Training for your staff',
      'Custom reports and roles',
      'Priority support',
    ],
    cta: 'Talk to us',
  },
];
export const npr = (n: number) => 'NPR ' + n.toLocaleString('en-IN');

export const FAQ: [string, string][] = [
  [
    'What is Hisaab?',
    'Hisaab is billing, stock and double-entry accounting software for small businesses in Nepal: shops, wholesalers, distributors and print shops. You record sales, purchases and payments; Hisaab keeps the ledgers and produces the trial balance, profit and loss and balance sheet.',
  ],
  [
    'Does Hisaab work in Nepali and with BS dates?',
    'Yes. You can switch the app between English and Nepali, and between Bikram Sambat (BS) and AD dates, at any time. The fiscal year starts on 1 Shrawan and amounts use lakh grouping, such as Rs. 5,77,080.',
  ],
  [
    'Is Hisaab approved by the Inland Revenue Department (IRD)?',
    'Not yet. Hisaab is not IRD-certified billing software, so VAT tax invoices and CBMS submission are switched off. You can use it for bookkeeping, stock, quotations, sales records and reports.',
  ],
  [
    'Do I need to know accounting?',
    'No. You fill in bills, receipts and payments the way you already do. Hisaab writes the matching debit and credit entries for you, and every report comes from those entries.',
  ],
  [
    'Can I use it on my phone?',
    'Yes. Hisaab runs in the browser on phones, tablets and computers. On a phone it has a bottom tab bar and large buttons, so staff can make bills at the counter.',
  ],
  [
    'What happens if the internet drops while I am making a bill?',
    'The draft is kept on your device. When you are back online you can review it and post it to your books. Posting itself always needs a connection, so the same bill is never posted twice.',
  ],
  [
    'Can a posted bill be edited or deleted?',
    'No. Once posted, an entry is final, which keeps your books trustworthy. You correct a mistake with a return or a reversal that points back to the original entry.',
  ],
  [
    'Can my staff use it with limited access?',
    'Yes. There are five roles: Owner, Accountant, Sales, Warehouse and Viewer. Each role sees only the screens it needs, and every change is recorded with who made it.',
  ],
  [
    'How is my data kept safe?',
    'Each company’s records are kept apart from every other company’s. Connections are encrypted, passwords are stored as one-way hashes, and the database is backed up every hour into encrypted copies that are test-restored and kept in a second region.',
  ],
  [
    'Can I bring in my existing records?',
    'Yes. Products, contacts, opening stock and opening balances can be imported from CSV files, which you can export from Excel or most accounting software. Hisaab checks the whole file and shows a preview before anything is saved.',
  ],
  [
    'Does Hisaab track print and production jobs?',
    'Yes. Any quotation or invoice can be tracked as a job that moves through received, designing, in production, ready for pickup and delivered, with its value and balance due on the card.',
  ],
  [
    'How do I get a Hisaab workspace?',
    'Start a free trial from this website: enter your business name, your name, your email and a password, then type the 6-digit code we email you. Your workspace opens at once with 14 days of every Pro feature. Choose a plan and pay by QR from inside Hisaab whenever you are ready.',
  ],
];

/* One entry per public page: used for <title>, description, canonical link, sitemap and llms.txt. */
/** `name` is the page's short name, used in breadcrumbs (structured data) where the full title would be too long. */
/** `lang` and `alternate` mark a page written in Nepali and its English twin (or the reverse), for hreflang. */
export type PageMeta = {
  path: string;
  name: string;
  title: string;
  description: string;
  priority: number;
  lang?: 'en' | 'ne';
  alternate?: string;
};
export const PAGES: PageMeta[] = [
  {
    path: '/',
    name: 'Hisaab',
    title: 'Hisaab: billing, stock and accounting software for Nepal',
    description:
      'Billing, stock and double-entry accounting for shops, wholesalers and print shops in Nepal. English and Nepali, BS dates, lakh grouping, works on any phone.',
    priority: 1,
  },
  {
    path: '/features',
    name: 'Features',
    title: 'Features: billing, stock, dues and reports · Hisaab',
    description:
      'Sales and billing, stock and warehouses, purchases, dues and collections, job orders, reports, Nepali and BS dates, and team roles: eight parts of one set of books.',
    priority: 0.9,
  },
  ...FEATURES.map(f => ({
    path: `/features/${f.slug}`,
    name: f.name,
    title: `${f.name} for Nepali businesses · Hisaab`,
    description: `${f.lede}`.slice(0, 158),
    priority: 0.8,
  })),
  {
    path: '/pricing',
    name: 'Pricing',
    title: 'Pricing: plans from NPR 1,500 a month · Hisaab',
    description:
      'Hisaab plans in Nepalese rupees: Basic (NPR 1,500 a month) for a single shop, Pro (NPR 3,500) for wholesalers and print shops with staff, Enterprise on quote.',
    priority: 0.9,
  },
  {
    path: '/about',
    name: 'About',
    title: 'About Hisaab and Tech Sangi',
    description:
      'Why Hisaab exists, who builds it, and what it deliberately does and does not do. Built in Nepal by Tech Sangi.',
    priority: 0.6,
  },
  {
    path: '/contact',
    name: 'Contact',
    title: 'Contact Tech Sangi · Hisaab',
    description:
      'Ask which plan suits your shop, how to bring in your records, or get help with your account. Hisaab is built and supported in Nepal by Tech Sangi.',
    priority: 0.6,
  },
  {
    path: '/faq',
    name: 'Questions and answers',
    title: 'Questions and answers about Hisaab',
    description:
      'Answers about Hisaab: Nepali and BS dates, IRD status, offline drafts, data safety, staff roles, imports and pricing.',
    priority: 0.7,
  },
  {
    path: '/security',
    name: 'Security',
    title: 'Security and backups · Hisaab',
    description:
      'How Hisaab protects your books: company isolation, roles, records that cannot be altered, encrypted hourly backups and secure sign-in.',
    priority: 0.5,
  },
  {
    path: '/privacy',
    name: 'Privacy policy',
    title: 'Privacy policy · Hisaab',
    description:
      'What information Hisaab, the accounting software from Tech Sangi, stores about you and your business, why, where it is kept, and the choices you have.',
    priority: 0.3,
  },
  {
    path: '/terms',
    name: 'Terms of use',
    title: 'Terms of use · Hisaab',
    description:
      'The terms for using Hisaab, Tech Sangi’s billing, stock and accounting software for businesses in Nepal: your account, your data, payment and availability.',
    priority: 0.3,
  },
  ...(['en', 'ne'] as const).flatMap(lang => {
    const other = lang === 'en' ? 'ne' : 'en';
    return [
      {
        path: guidePath(lang),
        name: GUIDE_TITLE[lang],
        title: lang === 'en' ? 'User guide: how to use Hisaab' : 'प्रयोगकर्ता गाइड: Hisaab कसरी चलाउने',
        description: GUIDE_DESCRIPTION[lang],
        priority: 0.7,
        lang,
        alternate: guidePath(other),
      },
      ...CHAPTERS.map(c => ({
        path: guidePath(lang, c.slug),
        name: c.title[lang],
        title: `${c.title[lang]} · ${GUIDE_TITLE[lang]}`,
        description: c.summary[lang],
        priority: 0.6,
        lang,
        alternate: guidePath(other, c.slug),
      })),
    ];
  }),
];
export const pageMeta = (path: string) => PAGES.find(p => p.path === path);
export const PUBLIC_PATHS = PAGES.map(p => p.path);
