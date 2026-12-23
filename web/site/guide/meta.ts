/* The guide's chapter list and titles: small, so every public page can know the guide's pages (titles, sitemap,
   links) without loading its text, which is in its own chunk (Guide.tsx and the chapter files). */
import { tx, type Lang, type Text } from './types';

export type ChapterMeta = { slug: string; title: Text; summary: Text };

export const CHAPTER_META: ChapterMeta[] = [
  {
    slug: 'start',
    title: tx('Start here', 'यहाँबाट सुरु गर्नुहोस्'),
    summary: tx(
      'What Hisaab does, how to sign in, the Overview page and using it on a phone.',
      'Hisaab ले के गर्छ, कसरी साइन इन गर्ने, अवलोकन पेज र फोनमा प्रयोग।',
    ),
  },
  {
    slug: 'setup',
    title: tx('Set up your business', 'व्यवसाय सेटअप'),
    summary: tx(
      'Company details and VAT, staff logins, customers and suppliers, products, and importing a list.',
      'कम्पनी विवरण र VAT, कर्मचारी लगइन, ग्राहक र आपूर्तिकर्ता, वस्तु, र सूची आयात।',
    ),
  },
  {
    slug: 'selling',
    title: tx('Selling', 'बिक्री'),
    summary: tx(
      'Make an invoice with discounts and VAT, post it, print or send it, and record the payment.',
      'छुट र VAT सहित बीजक बनाउने, प्रविष्ट गर्ने, छाप्ने वा पठाउने, र भुक्तानी लेख्ने।',
    ),
  },
  {
    slug: 'jobs',
    title: tx('Quotations and jobs', 'मूल्य प्रस्ताव र कामहरू'),
    summary: tx(
      'Quote, take an advance, track work through each stage, then invoice.',
      'मूल्य प्रस्ताव दिने, अग्रिम लिने, कामलाई हरेक चरणमा ट्र्याक गर्ने, अनि बीजक बनाउने।',
    ),
  },
  {
    slug: 'buying',
    title: tx('Buying', 'खरिद'),
    summary: tx(
      'Purchase orders, goods arriving, the supplier’s bill and paying the supplier.',
      'खरिद आदेश, सामान आइपुग्ने, आपूर्तिकर्ताको बीजक र आपूर्तिकर्तालाई भुक्तानी।',
    ),
  },
  {
    slug: 'returns',
    title: tx('Returns and mistakes', 'फिर्ता र गल्ती'),
    summary: tx(
      'Sales returns, refunds, and undoing a payment entered by mistake.',
      'बिक्री फिर्ता, रकम फिर्ता, र गल्तीले लेखिएको भुक्तानी उल्टाउने।',
    ),
  },
  {
    slug: 'stock',
    title: tx('Stock', 'मौज्दात'),
    summary: tx(
      'Receive, move and count stock, and see what is running low.',
      'सामान प्राप्ति, सार्ने र गन्ने, र के सकिँदै छ हेर्ने।',
    ),
  },
  {
    slug: 'money',
    title: tx('Money and reports', 'पैसा र प्रतिवेदन'),
    summary: tx(
      'Cash and bank, expenses, the reports owners use most, and asking questions about your books.',
      'नगद र बैंक, खर्च, मालिकले धेरै प्रयोग गर्ने प्रतिवेदन, र हिसाबबारे प्रश्न सोध्ने।',
    ),
  },
  {
    slug: 'safety',
    title: tx('Keep your books safe', 'हिसाब सुरक्षित राख्नुहोस्'),
    summary: tx(
      'Excel backups, locking a finished month or year, and your own password and settings.',
      'एक्सेल ब्याकअप, सकिएको महिना वा वर्ष बन्द गर्ने, र आफ्नो पासवर्ड तथा सेटिङ।',
    ),
  },
  {
    slug: 'roles',
    title: tx('Who can do what', 'कसले के गर्न सक्छ'),
    summary: tx('The five roles and what each one can see and do.', 'पाँच भूमिका र हरेकले के हेर्न र गर्न सक्छ।'),
  },
  {
    slug: 'keyboard',
    title: tx('Keyboard and accessibility', 'किबोर्ड र पहुँच'),
    summary: tx(
      'Every shortcut, the command palette, and using Hisaab with a screen reader or without a mouse.',
      'सबै सर्टकट, आदेश प्यालेट, र स्क्रिन रिडर वा माउसबिना Hisaab प्रयोग।',
    ),
  },
  {
    slug: 'glossary',
    title: tx('Words in Hisaab', 'Hisaab का शब्दहरू'),
    summary: tx(
      'The accounting words you will see, in English and Nepali, in plain language.',
      'तपाईंले देख्ने लेखाका शब्दहरू, अंग्रेजी र नेपालीमा, सरल भाषामा।',
    ),
  },
  {
    slug: 'faq',
    title: tx('Quick answers', 'छोटा जवाफ'),
    summary: tx('Common problems and what to do.', 'सामान्य समस्या र के गर्ने।'),
  },
];

export const guidePath = (lang: Lang, slug?: string) => `${lang === 'ne' ? '/ne' : ''}/guide${slug ? '/' + slug : ''}`;

export const GUIDE_TITLE = tx('Hisaab user guide', 'Hisaab प्रयोगकर्ता गाइड');
export const GUIDE_DESCRIPTION = tx(
  'How to use Hisaab: sign in, set up your company, make invoices, record payments, buy stock, handle returns, read reports and keep your books safe. In English and Nepali.',
  'Hisaab कसरी चलाउने: साइन इन, कम्पनी सेटअप, बीजक, भुक्तानी, खरिद, फिर्ता, प्रतिवेदन र हिसाब सुरक्षित राख्ने। अंग्रेजी र नेपालीमा।',
);
