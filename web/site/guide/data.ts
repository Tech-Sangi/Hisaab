/* The whole user guide: chapters, the roles table and the glossary, in English and Nepali. */
import { CHAPTERS_1 } from './chapters-1';
import { CHAPTERS_2 } from './chapters-2';
import { CHAPTER_META, GUIDE_TITLE, guidePath } from './meta';
import { tx, type Chapter, type Text } from './types';

export { GUIDE_TITLE, guidePath };

const BODIES = new Map([...CHAPTERS_1, ...CHAPTERS_2].map(c => [c.slug, c]));
export const CHAPTERS: Chapter[] = CHAPTER_META.map(m => ({ ...m, sections: BODIES.get(m.slug)!.sections }));

/** The chapter a section id belongs to, so [text](#id) can link across chapters. */
export const chapterOf = (id: string) =>
  CHAPTERS.find(c => c.slug === id) ?? CHAPTERS.find(c => c.sections.some(s => s.id === id));

export const GUIDE_LEDE = tx(
  'How to use Hisaab, from your first sign-in to closing the year. Each picture is from the app, and its numbers match the steps under it.',
  'पहिलो साइन इनदेखि वर्ष बन्द गर्दासम्म Hisaab कसरी चलाउने। हरेक तस्बिर एपकै हो, र त्यसका नम्बर मुनिका चरणसँग मिल्छन्।',
);

/** [role, what they can do, a typical person] */
export const ROLES: [Text, Text, Text][] = [
  [
    tx('Owner', 'मालिक'),
    tx(
      'Everything, including company settings, staff, imports, locking periods and the audit history.',
      'सबै कुरा, कम्पनी सेटिङ, कर्मचारी, आयात, अवधि बन्द गर्ने र अभिलेख इतिहाससहित।',
    ),
    tx('The business owner', 'व्यवसायको मालिक'),
  ],
  [
    tx('Accountant', 'लेखापाल'),
    tx(
      'All sales, buying, money and reports. Imports and fiscal periods. Refunds and reversing payments. Not company settings or staff.',
      'सबै बिक्री, खरिद, पैसा र प्रतिवेदन। आयात र लेखा अवधि। रकम फिर्ता र भुक्तानी उल्टाउने। कम्पनी सेटिङ र कर्मचारी होइन।',
    ),
    tx('Your accountant or bookkeeper', 'तपाईंको लेखापाल वा हिसाब राख्ने व्यक्ति'),
  ],
  [
    tx('Sales', 'बिक्री'),
    tx(
      'Invoices, quotations, receipts from customers and sales returns.',
      'बीजक, मूल्य प्रस्ताव, ग्राहकबाट प्राप्ति र बिक्री फिर्ता।',
    ),
    tx('Counter staff', 'काउन्टरका कर्मचारी'),
  ],
  [
    tx('Warehouse', 'गोदाम'),
    tx(
      'Goods receipts, stock transfers, stock adjustments and purchase returns.',
      'सामान प्राप्ति, मौज्दात स्थानान्तरण, समायोजन र खरिद फिर्ता।',
    ),
    tx('Store keeper', 'भण्डारे'),
  ],
  [
    tx('Viewer', 'हेर्ने मात्र'),
    tx(
      'Can look at everything, including costs and reports, but can’t record anything.',
      'लागत र प्रतिवेदनसहित सबै हेर्न सक्छन्, तर केही लेख्न सक्दैनन्।',
    ),
    tx('A partner or an auditor', 'साझेदार वा लेखा परीक्षक'),
  ],
];

/** [term, plain meaning] — the English term is shown beside the Nepali one in both languages. */
export const GLOSSARY: [Text, Text][] = [
  [tx('Invoice', 'बीजक'), tx('The bill you give a customer for a sale.', 'बिक्रीका लागि ग्राहकलाई दिने बिल।')],
  [
    tx('Draft', 'मस्यौदा'),
    tx(
      'A record you are still writing. It changes nothing in your books until you post it.',
      'लेख्दै गरेको अभिलेख। प्रविष्ट नगरेसम्म हिसाबमा केही बदलिँदैन।',
    ),
  ],
  [
    tx('Post', 'प्रविष्ट'),
    tx(
      'Make a record final. Stock and balances change, and it can only be undone by a return or reversal.',
      'अभिलेखलाई अन्तिम बनाउने। मौज्दात र बाँकी बदलिन्छ, र फिर्ता वा उल्टाएर मात्र सच्याउन सकिन्छ।',
    ),
  ],
  [tx('Receipt', 'प्राप्ति'), tx('Money a customer paid you.', 'ग्राहकले तपाईंलाई तिरेको पैसा।')],
  [
    tx('Advance', 'अग्रिम'),
    tx(
      'Money paid before the invoice, for example a deposit on a quotation. It is set against the invoice later.',
      'बीजकअघि तिरेको पैसा, जस्तै मूल्य प्रस्तावमा दिएको धरौटी। पछि बीजकमा मिलाइन्छ।',
    ),
  ],
  [tx('Credit sale', 'उधारो बिक्री'), tx('A sale the customer pays for later.', 'ग्राहकले पछि तिर्ने गरी गरेको बिक्री।')],
  [tx('Receivable', 'उठाउन बाँकी'), tx('Money customers still owe you.', 'ग्राहकले तपाईंलाई अझै तिर्न बाँकी रकम।')],
  [tx('Payable', 'तिर्न बाँकी'), tx('Money you still owe suppliers.', 'तपाईंले आपूर्तिकर्तालाई अझै तिर्न बाँकी रकम।')],
  [
    tx('Ledger', 'खाता'),
    tx(
      'The running list of every entry for one customer, supplier or account, with the balance after each.',
      'एउटा ग्राहक, आपूर्तिकर्ता वा खाताका सबै प्रविष्टिको क्रमिक सूची, हरेकपछिको बाँकीसहित।',
    ),
  ],
  [
    tx('Journal', 'जर्नल'),
    tx(
      'The day-by-day record of entries. Hisaab writes it for you from your sales, purchases and payments.',
      'दिनदिनैका प्रविष्टिको अभिलेख। बिक्री, खरिद र भुक्तानीबाट Hisaab आफैं लेख्छ।',
    ),
  ],
  [
    tx('Debit and credit', 'डेबिट र क्रेडिट'),
    tx(
      'The two sides of every entry. They always add up to the same amount, which is how the books stay balanced.',
      'हरेक प्रविष्टिका दुई पाटा। दुवैको जोड सधैं बराबर हुन्छ, यसैले हिसाब सन्तुलित रहन्छ।',
    ),
  ],
  [
    tx('Trial balance', 'सन्तुलन परीक्षण'),
    tx(
      'A list of every account’s balance, used to check that debits equal credits.',
      'सबै खाताको बाँकीको सूची, डेबिट र क्रेडिट बराबर छन् कि जाँच्न।',
    ),
  ],
  [
    tx('Balance sheet', 'वासलात'),
    tx('What the business owns and owes on one day.', 'कुनै एक दिनमा व्यवसायसँग के छ र कति तिर्न बाँकी छ।'),
  ],
  [
    tx('Profit & loss', 'नाफा नोक्सान'),
    tx('What you earned minus what it cost, over a period.', 'कुनै अवधिमा कमाएको रकमबाट लागत घटाएर।'),
  ],
  [
    tx('VAT', 'मूल्य अभिवृद्धि कर (VAT)'),
    tx(
      'Value added tax, 13% in Nepal. Only VAT-registered businesses charge it.',
      'मूल्य अभिवृद्धि कर, नेपालमा १३%। VAT मा दर्ता भएका व्यवसायले मात्र लगाउँछन्।',
    ),
  ],
  [
    tx('PAN', 'स्थायी लेखा नम्बर (PAN)'),
    tx(
      'The tax number the Inland Revenue Department gives a business or person.',
      'आन्तरिक राजस्व विभागले व्यवसाय वा व्यक्तिलाई दिने कर नम्बर।',
    ),
  ],
  [
    tx('Fiscal year', 'आर्थिक वर्ष'),
    tx('Nepal’s accounting year, from 1 Shrawan to the end of Asar.', 'नेपालको लेखा वर्ष, साउन १ देखि असार मसान्तसम्म।'),
  ],
  [
    tx('BS and AD', 'बि.सं. र ई.सं.'),
    tx(
      'Bikram Sambat and the Western calendar. Hisaab shows either; select AD or BS in the top bar.',
      'बिक्रम संवत् र ईस्वी संवत्। Hisaab ले दुवै देखाउँछ; माथिको पट्टीमा AD वा BS छान्नुहोस्।',
    ),
  ],
  [
    tx('Opening balance', 'सुरु बाँकी'),
    tx(
      'What was in cash, bank, stock or a customer’s account on the day you started using Hisaab.',
      'Hisaab चलाउन सुरु गरेको दिन नगद, बैंक, मौज्दात वा ग्राहकको खातामा भएको रकम।',
    ),
  ],
  [
    tx('Goods receipt', 'सामान प्राप्ति'),
    tx('The record that goods arrived from a supplier.', 'आपूर्तिकर्ताबाट सामान आइपुगेको अभिलेख।'),
  ],
  [
    tx('Warehouse', 'गोदाम'),
    tx('A place where you keep stock: a shop, a store room or a godown.', 'मौज्दात राख्ने ठाउँ: पसल, भण्डार कोठा वा गोदाम।'),
  ],
  [
    tx('Reorder level', 'न्यूनतम मौज्दात'),
    tx('The quantity at which Hisaab tells you to buy more of a product.', 'जुन परिमाणमा पुगेपछि Hisaab ले थप किन्न भन्छ।'),
  ],
  [
    tx('Reconciliation', 'मिलान'),
    tx(
      'Checking that your records match the bank statement or the cash drawer.',
      'आफ्नो अभिलेख बैंक विवरण वा क्यास ड्रअरसँग मिल्छ कि जाँच्ने काम।',
    ),
  ],
];

/** The guide's own words, for its frame. */
export const UI = {
  contents: tx('Contents', 'विषयसूची'),
  inChapter: tx('In this chapter', 'यो अध्यायमा'),
  search: tx('Search the guide', 'गाइडमा खोज्नुहोस्'),
  searchHint: tx('For example: refund, VAT, backup', 'जस्तै: फिर्ता, VAT, ब्याकअप'),
  results: (n: number) => tx(`${n} ${n === 1 ? 'result' : 'results'}`, `${n} नतिजा`),
  none: tx(
    'Nothing matches. Try a shorter word, or the name of a button in the app.',
    'केही मिलेन। छोटो शब्द, वा एपको बटनको नाम लेखेर हेर्नुहोस्।',
  ),
  previous: tx('Previous', 'अघिल्लो'),
  next: tx('Next', 'अर्को'),
  allChapters: tx('All chapters', 'सबै अध्याय'),
  print: tx('Print or save as PDF', 'प्रिन्ट वा PDF मा सेभ'),
  other: tx('नेपालीमा पढ्नुहोस्', 'Read in English'),
  tip: tx('Tip', 'सुझाव'),
  warn: tx('Careful', 'ध्यान दिनुहोस्'),
  role: tx('Role', 'भूमिका'),
  canDo: tx('Can do', 'गर्न सक्ने काम'),
  typical: tx('Typical person', 'सामान्यतया को'),
  phoneOverview: tx('Overview on a phone', 'फोनमा अवलोकन'),
  phoneSale: tx('A new invoice on a phone', 'फोनमा नयाँ बीजक'),
  groups: {
    general: tx('Anywhere', 'जहाँ पनि'),
    go: tx('Go to a page: press g, then the letter', 'पेजमा जानुहोस्: g थिचेर अक्षर थिच्नुहोस्'),
    editing: tx('In forms', 'फारममा'),
  },
  macNote: tx('On a Mac, use ⌘ where this says Ctrl.', 'Mac मा Ctrl को सट्टा ⌘ प्रयोग गर्नुहोस्।'),
  pictures: tx('Pictures show the app in English for now.', 'अहिलेलाई तस्बिरमा एप अंग्रेजीमा देखिन्छ।'),
};
