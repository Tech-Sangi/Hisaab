import { tx, type ChapterBody } from './types';

/* Chapters 1–4. English follows docs/manual (the team's printed manual); Nepali is a translation of it. */
export const CHAPTERS_1: ChapterBody[] = [
  {
    slug: 'start',
    sections: [
      {
        id: 'what',
        title: tx('What Hisaab does', 'Hisaab ले के गर्छ'),
        blocks: [
          {
            p: tx(
              'Hisaab keeps the books for a shop or small business in Nepal: what you sell, what you buy, who owes you, who you owe, and what is in stock. You don’t need to know accounting. You record what happened (a sale, a payment, a delivery) and Hisaab does the bookkeeping behind it.',
              'Hisaab ले नेपालका पसल र साना व्यवसायको हिसाब राख्छ: के बेच्नुभयो, के किन्नुभयो, कसले तपाईंलाई तिर्न बाँकी छ, तपाईंले कसलाई तिर्न बाँकी छ, र मौज्दातमा के छ। लेखा जान्नु पर्दैन। जे भयो (बिक्री, भुक्तानी, सामान आयो) त्यो लेख्नुहोस्, पछाडिको लेखा Hisaab आफैं मिलाउँछ।',
            ),
          },
          {
            tip: tx(
              'How to read this guide: each picture has numbered markers. The steps under the picture use the same numbers. Words in green are written exactly as they appear in the app.',
              'यो गाइड कसरी पढ्ने: हरेक चित्रमा नम्बर लेखिएका चिन्ह छन्। चित्रमुनिका चरणहरूमा उही नम्बर छन्। हरियो अक्षरमा लेखिएका शब्द एपमा जस्तै लेखिएका छन्; कोष्ठमा अंग्रेजी नाम पनि दिइएको छ।',
            ),
          },
        ],
      },
      {
        id: 'sign-in',
        title: tx('Sign in', 'साइन इन'),
        blocks: [
          {
            fig: 'sign-in',
            alt: tx(
              'The Hisaab sign-in form with email and password fields',
              'इमेल र पासवर्ड फिल्डसहितको Hisaab साइन इन फारम',
            ),
            narrow: true,
            steps: [
              [
                1,
                'Type the email address your owner used when they added you.',
                'मालिकले तपाईंलाई थप्दा प्रयोग गरेको इमेल ठेगाना लेख्नुहोस्।',
              ],
              [
                2,
                'Type your password. The first time, use the password the owner gave you, then change it (see [My account](#account)).',
                'पासवर्ड लेख्नुहोस्। पहिलो पटक मालिकले दिएको पासवर्ड प्रयोग गर्नुहोस्, अनि बदल्नुहोस् ([मेरो खाता](#account) हेर्नुहोस्)।',
              ],
              [
                4,
                'Forgot it? Select {{Forgot password?}} and follow the email.',
                'बिर्सनुभयो? {{Forgot password?}} छान्नुहोस् र इमेलमा आएको निर्देशन पालना गर्नुहोस्।',
              ],
              [3, 'Select {{Sign in}}.', '{{Sign in}} छान्नुहोस्।'],
            ],
          },
        ],
      },
      {
        id: 'google',
        title: tx('Sign in with Google', 'Google बाट साइन इन'),
        blocks: [
          {
            p: tx(
              'If your Hisaab login uses a Gmail or Google Workspace address, select {{Continue with Google}} on the sign-in page instead of typing a password. Google checks it is you, and Hisaab opens your company. The Google account’s email must be the same as the email on your Hisaab login.',
              'तपाईंको Hisaab लगइन Gmail वा Google Workspace इमेलमा छ भने, पासवर्ड लेख्नुको सट्टा साइन इन पेजमा {{Continue with Google}} छान्नुहोस्। Google ले तपाईं नै हो भनी जाँच्छ, अनि Hisaab ले तपाईंको कम्पनी खोल्छ। Google खाताको इमेल र Hisaab लगइनको इमेल एउटै हुनुपर्छ।',
            ),
          },
          {
            p: tx(
              'Where new businesses may sign up, a Google address with no Hisaab account yet goes to a short setup page instead. It asks for the business name, your name, PAN (optional, 9 digits), phone, address, whether you are VAT registered, and how much cash and bank balance you have today. Hisaab records those two amounts as your opening balances, so your books start right.',
              'नयाँ व्यवसाय दर्ता खुला भएको ठाउँमा, Hisaab खाता नभएको Google इमेल छोटो सेटअप पेजमा पुग्छ। त्यहाँ व्यवसायको नाम, तपाईंको नाम, PAN (वैकल्पिक, ९ अङ्क), फोन, ठेगाना, VAT दर्ता छ कि छैन, र आज हातमा कति नगद र बैंकमा कति रकम छ भनेर सोधिन्छ। Hisaab ले ती दुई रकमलाई सुरु मौज्दातका रूपमा लेख्छ, ताकि हिसाब ठीकसँग सुरु होस्।',
            ),
          },
          {
            tip: tx(
              'Staff are added by the owner (see [Add your staff](#team)). If Google says there is no account for your email, ask the owner to add that exact address.',
              'कर्मचारीलाई मालिकले थप्छन् ([कर्मचारी थप्नुहोस्](#team) हेर्नुहोस्)। तपाईंको इमेलमा खाता छैन भनेर देखायो भने, मालिकलाई ठ्याक्कै त्यही इमेल थप्न भन्नुहोस्।',
            ),
          },
        ],
      },
      {
        id: 'overview',
        title: tx('The Overview page', 'अवलोकन पेज'),
        blocks: [
          {
            p: tx(
              'Owners and accountants land on the Overview. It answers the morning questions: how much money do we have, who should we collect from, who do we have to pay, and what is running low. Sales staff start on Sales, and warehouse staff start on Inventory.',
              'मालिक र लेखापाल अवलोकन पेजमा पुग्छन्। यसले बिहानका प्रश्नको जवाफ दिन्छ: हामीसँग कति पैसा छ, कसबाट उठाउनुपर्छ, कसलाई तिर्नुपर्छ, र के सकिँदै छ। बिक्री कर्मचारी बिक्री पेजबाट र गोदाम कर्मचारी मौज्दात पेजबाट सुरु गर्छन्।',
            ),
          },
          {
            fig: 'overview',
            alt: tx(
              'The Overview page with the menu on the left and money figures in the middle',
              'बायाँ मेनु र बीचमा रकमहरूसहितको अवलोकन पेज',
            ),
            steps: [
              [
                1,
                'The menu. Everything in Hisaab is one click from here. The items you see depend on your role.',
                'मेनु। Hisaab का सबै कुरा यहाँबाट एक क्लिकमा पुगिन्छ। तपाईंले देख्ने विकल्प तपाईंको भूमिकामा भर पर्छ।',
              ],
              [2, 'Search for any customer, product or invoice number.', 'कुनै पनि ग्राहक, वस्तु वा बीजक नम्बर खोज्नुहोस्।'],
              [
                3,
                'Switch dates between {{AD}} and {{BS}}. Pick the one you think in; the books are the same either way.',
                'मिति {{AD}} र {{BS}} बीच बदल्नुहोस्। तपाईंलाई सजिलो लाग्ने छान्नुहोस्; हिसाब दुवैमा उस्तै हुन्छ।',
              ],
              [4, 'Switch the whole app into {{नेपाली}}.', 'पूरै एप {{नेपाली}} मा बदल्नुहोस्।'],
              [
                5,
                '{{Cash and bank}}: the money you actually have today.',
                '{{Cash and bank}}: आज तपाईंसँग साँच्चै भएको पैसा।',
              ],
              [6, '{{Record receipt}}: a customer paid you.', '{{Record receipt}}: ग्राहकले तपाईंलाई तिर्यो।'],
              [
                7,
                '{{New sale}}: you sold something. This is the button you’ll use most.',
                '{{New sale}}: तपाईंले केही बेच्नुभयो। सबैभन्दा धेरै प्रयोग हुने बटन यही हो।',
              ],
            ],
          },
          {
            fig: 'overview-collect',
            alt: tx(
              'Collect first list, supplier payments and reorder list',
              'पहिले उठाउने सूची, आपूर्तिकर्ता भुक्तानी र अर्डर गर्नुपर्ने सूची',
            ),
            steps: [
              [
                1,
                '{{Collect first}} lists unpaid invoices, oldest first, with how many days late each one is. Phone these customers first.',
                '{{Collect first}} मा नतिरेका बीजक, पुरानोदेखि क्रमशः, कति दिन ढिला भयो सहित देखिन्छ। यी ग्राहकलाई पहिले फोन गर्नुहोस्।',
              ],
              [2, '{{Supplier payments}} shows what you owe soon.', '{{Supplier payments}} ले छिट्टै तिर्नुपर्ने रकम देखाउँछ।'],
              [
                3,
                '{{Reorder soon}} shows products close to their reorder level.',
                '{{Reorder soon}} ले न्यूनतम मौज्दातको नजिक पुगेका वस्तु देखाउँछ।',
              ],
            ],
          },
        ],
      },
      {
        id: 'phone',
        title: tx('On your phone', 'फोनमा'),
        blocks: [
          {
            p: tx(
              'Hisaab works in the phone’s browser; there is nothing to install. The menu moves to a bar at the bottom: {{Overview}}, {{Sales}}, {{Purchases}}, {{Contacts}} and {{More}} for everything else. Forms are the same as on a computer, one field under another.',
              'Hisaab फोनको ब्राउजरमै चल्छ; केही इन्स्टल गर्नु पर्दैन। मेनु तल पट्टीमा सर्छ: {{Overview}}, {{Sales}}, {{Purchases}}, {{Contacts}}, र बाँकी सबैका लागि {{More}}। फारमहरू कम्प्युटरमा जस्तै हुन्छन्, एउटा फिल्डमुनि अर्को।',
            ),
          },
          { phones: true },
        ],
      },
    ],
  },
  {
    slug: 'setup',
    sections: [
      {
        id: 'company',
        title: tx('Company details, VAT and accounting style', 'कम्पनी विवरण, VAT र लेखा शैली'),
        blocks: [
          {
            p: tx(
              'The owner does this once, usually on the first day. It takes about half an hour if you have your product list ready. Open {{Settings}} at the bottom of the menu.',
              'यो काम मालिकले एक पटक, प्रायः पहिलो दिन गर्छन्। वस्तुको सूची तयार छ भने करिब आधा घण्टा लाग्छ। मेनुको तल {{Settings}} खोल्नुहोस्।',
            ),
          },
          {
            fig: 'settings-company',
            alt: tx(
              'Company settings with accounting style, company details, VAT and warehouses',
              'लेखा शैली, कम्पनी विवरण, VAT र गोदामसहितको कम्पनी सेटिङ',
            ),
            steps: [
              [
                3,
                '{{Accounting style}}. Choose {{Simple}} if you just want cash, QR payments, expenses and who owes what. Choose {{Advanced}} if your accountant needs journals, bank reconciliation, the trial balance and the balance sheet. You can switch later.',
                '{{Accounting style}}। नगद, QR भुक्तानी, खर्च र कसको कति बाँकी मात्र चाहिन्छ भने {{Simple}} छान्नुहोस्। लेखापाललाई जर्नल, बैंक मिलान, सन्तुलन परीक्षण र वासलात चाहिन्छ भने {{Advanced}} छान्नुहोस्। पछि बदल्न सकिन्छ।',
              ],
              [
                1,
                '{{Company details}}: your business name, PAN and address. These print on every invoice.',
                '{{Company details}}: व्यवसायको नाम, PAN र ठेगाना। यी हरेक बीजकमा छापिन्छन्।',
              ],
              [
                2,
                'Tick {{Company is VAT registered}} only if you are registered for VAT. This adds the {{Add 13% VAT}} option to invoices.',
                'VAT मा दर्ता हुनुहुन्छ भने मात्र {{Company is VAT registered}} मा चिन्ह लगाउनुहोस्। यसले बीजकमा {{Add 13% VAT}} विकल्प थप्छ।',
              ],
              [
                4,
                '{{Branches & warehouses}}: add each place you keep stock with {{Add warehouse}}. One shop with a back store can be one warehouse.',
                '{{Branches & warehouses}}: सामान राख्ने हरेक ठाउँ {{Add warehouse}} बाट थप्नुहोस्। पछाडि स्टोर भएको एउटा पसल एउटै गोदाम हुन सक्छ।',
              ],
            ],
          },
        ],
      },
      {
        id: 'team',
        title: tx('Add your staff', 'कर्मचारी थप्नुहोस्'),
        blocks: [
          {
            p: tx(
              'Give each person their own login, so the history shows who did what. Open {{Team & roles}}.',
              'हरेक व्यक्तिलाई छुट्टै लगइन दिनुहोस्, ताकि इतिहासमा कसले के गर्‍यो भनेर देखियोस्। {{Team & roles}} खोल्नुहोस्।',
            ),
          },
          {
            fig: 'settings-team',
            alt: tx('The Add member form on the Team & roles tab', 'टोली र भूमिका ट्याबको सदस्य थप्ने फारम'),
            steps: [
              [1, '{{Full name}} and email address of the staff member.', 'कर्मचारीको {{Full name}} र इमेल ठेगाना।'],
              [
                2,
                '{{Role}} decides what they can see and do. See [Who can do what](#roles).',
                '{{Role}} ले उनीहरूले के हेर्न र गर्न सक्छन् भन्ने तय गर्छ। [कसले के गर्न सक्छ](#roles) हेर्नुहोस्।',
              ],
              [
                3,
                '{{Initial password}}: tell it to them in person. They should change it after signing in.',
                '{{Initial password}}: उहाँलाई आफैं भेटेर भन्नुहोस्। साइन इन गरेपछि उहाँले बदल्नुपर्छ।',
              ],
              [4, 'Select {{Add member}}.', '{{Add member}} छान्नुहोस्।'],
            ],
          },
        ],
      },
      {
        id: 'contacts',
        title: tx('Customers and suppliers', 'ग्राहक र आपूर्तिकर्ता'),
        blocks: [
          {
            p: tx(
              'Open {{Contacts}} and select {{Add contact}}. You can also skip this for one-off cash sales: invoices can go to {{Walk-in customer (no name)}}.',
              '{{Contacts}} खोलेर {{Add contact}} छान्नुहोस्। एक पटकको नगद बिक्रीका लागि यो छोड्न पनि सकिन्छ: बीजक {{Walk-in customer (no name)}} को नाममा बनाउन सकिन्छ।',
            ),
          },
          {
            fig: 'contact-add',
            alt: tx('The Add contact form', 'सम्पर्क थप्ने फारम'),
            narrow: true,
            steps: [
              [
                1,
                '{{Contact name}}: the shop or person, as you’d say it.',
                '{{Contact name}}: पसल वा व्यक्तिको नाम, तपाईं जसरी बोलाउनुहुन्छ।',
              ],
              [2, '{{Contact type}}: customer, supplier, or both.', '{{Contact type}}: ग्राहक, आपूर्तिकर्ता, वा दुवै।'],
              [
                3,
                '{{Credit days}}: how long they get to pay. 30 means an invoice is due 30 days after its date. Use 0 for cash-only customers.',
                '{{Credit days}}: तिर्न कति दिन पाउँछन्। ३० भनेको बीजकको मितिभन्दा ३० दिनपछि तिर्नुपर्ने। नगद मात्र किन्ने ग्राहकका लागि ० राख्नुहोस्।',
              ],
              [4, 'Select {{Save contact}}. PAN is optional.', '{{Save contact}} छान्नुहोस्। PAN वैकल्पिक हो।'],
            ],
          },
          {
            p: tx(
              'Select any contact to see their statement: every invoice and payment, and what is still open.',
              'कुनै पनि सम्पर्क छानेर उनको विवरण हेर्नुहोस्: सबै बीजक र भुक्तानी, अनि के बाँकी छ।',
            ),
          },
          {
            fig: 'contact-statement',
            alt: tx(
              'A customer statement with tabs for transactions, outstanding and ledger',
              'कारोबार, बाँकी र खाता ट्याबसहितको ग्राहक विवरण',
            ),
            steps: [
              [3, '{{Record payment}} when they pay you.', 'उहाँले तिर्दा {{Record payment}} छान्नुहोस्।'],
              [
                1,
                '{{Customer statement}}: what they bought, what they paid and what they still owe.',
                '{{Customer statement}}: के किने, कति तिरे र अझै कति बाँकी छ।',
              ],
              [
                2,
                '{{Transactions}}, {{Ledger}} and {{Outstanding}} show the same account three ways. {{Outstanding}} is the one to send when you ask for money.',
                '{{Transactions}}, {{Ledger}} र {{Outstanding}} ले एउटै खाता तीन तरिकाले देखाउँछन्। पैसा माग्दा पठाउने {{Outstanding}} हो।',
              ],
            ],
          },
        ],
      },
      {
        id: 'products',
        title: tx('Products', 'वस्तुहरू'),
        blocks: [
          { p: tx('Open {{Inventory}} and select {{Add product}}.', '{{Inventory}} खोलेर {{Add product}} छान्नुहोस्।') },
          {
            fig: 'product-add',
            alt: tx('The Add product form', 'वस्तु थप्ने फारम'),
            narrow: true,
            steps: [
              [1, 'Product name, the way it should print on the invoice.', 'वस्तुको नाम, बीजकमा जसरी छापिनुपर्छ।'],
              [
                5,
                'Tick {{Service or made-to-order}} for work you don’t keep in stock (design, printing, repairs). Hisaab won’t count stock for it.',
                'मौज्दातमा नराखिने कामका लागि (डिजाइन, छपाइ, मर्मत) {{Service or made-to-order}} मा चिन्ह लगाउनुहोस्। Hisaab ले यसको मौज्दात गन्दैन।',
              ],
              [
                2,
                '{{SKU}} is your own short code. {{Category}} groups products in reports.',
                '{{SKU}} तपाईंको आफ्नै छोटो कोड हो। {{Category}} ले प्रतिवेदनमा वस्तुलाई समूहमा राख्छ।',
              ],
              [
                3,
                '{{Sale price (NPR)}}. For items priced by quantity or size, choose {{By quantity}} or {{By size}} instead of {{One price}}.',
                '{{Sale price (NPR)}}। परिमाण वा नाप अनुसार मूल्य हुने वस्तुका लागि {{One price}} को सट्टा {{By quantity}} वा {{By size}} छान्नुहोस्।',
              ],
              [
                4,
                '{{Reorder level}}: when stock falls to this number, the product shows in {{Reorder soon}}.',
                '{{Reorder level}}: मौज्दात यो सङ्ख्यामा झरेपछि वस्तु {{Reorder soon}} मा देखिन्छ।',
              ],
              [
                null,
                'Scroll down and select {{Save product}}. If you sell in packs, set {{Base unit}} (for example bottle), {{Pack unit}} (carton) and {{Base units per pack}} (24).',
                'तल गएर {{Save product}} छान्नुहोस्। प्याकमा बेच्नुहुन्छ भने {{Base unit}} (जस्तै बोतल), {{Pack unit}} (कार्टुन) र {{Base units per pack}} (२४) राख्नुहोस्।',
              ],
            ],
          },
        ],
      },
      {
        id: 'import',
        title: tx('Already have a list? Import it', 'सूची पहिल्यै छ? आयात गर्नुहोस्'),
        blocks: [
          {
            p: tx(
              'If your contacts, products or opening stock are already in a spreadsheet, don’t type them one by one. Owners and accountants can open {{Settings}} → {{Data imports}}.',
              'सम्पर्क, वस्तु वा सुरु मौज्दात पहिल्यै स्प्रेडसिटमा छन् भने एक-एक गरी नलेख्नुहोस्। मालिक र लेखापालले {{Settings}} → {{Data imports}} खोल्न सक्छन्।',
            ),
          },
          {
            fig: 'settings-imports',
            alt: tx('The Data imports tab', 'अभिलेख आयात ट्याब'),
            steps: [
              [
                1,
                'Choose the {{Import type}}: contacts, products, opening stock and so on.',
                '{{Import type}} छान्नुहोस्: सम्पर्क, वस्तु, सुरु मौज्दात आदि।',
              ],
              [
                2,
                '{{Download template}}, open it in Excel and copy your list into it. Keep the column names as they are, and save it as CSV.',
                '{{Download template}} गरेर Excel मा खोल्नुहोस् र आफ्नो सूची त्यसमा सार्नुहोस्। स्तम्भका नाम नबदल्नुहोस्, र CSV का रूपमा सेभ गर्नुहोस्।',
              ],
              [
                3,
                'Choose the file under {{CSV file}} (or paste the rows into {{CSV contents}}), then select {{Preview import}} and check what will be added. If any row has an error, nothing is imported, so fix the row and try again.',
                '{{CSV file}} मा फाइल छान्नुहोस् (वा पङ्क्तिहरू {{CSV contents}} मा टाँस्नुहोस्), अनि {{Preview import}} छानेर के थपिन्छ जाँच्नुहोस्। कुनै पङ्क्तिमा गल्ती भए केही पनि आयात हुँदैन; त्यो पङ्क्ति सच्याएर फेरि प्रयास गर्नुहोस्।',
              ],
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'selling',
    sections: [
      {
        id: 'invoice',
        title: tx('Make an invoice', 'बीजक बनाउनुहोस्'),
        blocks: [
          {
            p: tx(
              'Every sale follows the same three steps: **fill the invoice, save it as a draft, then post it**. A draft is a note to yourself. It changes nothing in your books until you post it.',
              'हरेक बिक्रीका तीन चरण उस्तै हुन्छन्: **बीजक भर्नुहोस्, मस्यौदाका रूपमा राख्नुहोस्, अनि प्रविष्ट गर्नुहोस्**। मस्यौदा आफ्नै लागि टिपोट हो। प्रविष्ट नगरेसम्म यसले हिसाबमा केही बदल्दैन।',
            ),
          },
          {
            p: tx(
              'Select {{New sale}} on the Overview, or press n (or Ctrl K and type “sale”) anywhere in the app.',
              'अवलोकनमा {{New sale}} छान्नुहोस्, वा एपमा जहाँ पनि n थिच्नुहोस् (वा Ctrl K थिचेर “sale” लेख्नुहोस्)।',
            ),
          },
          {
            fig: 'sale-new',
            alt: tx(
              'The top of a new sales invoice: customer, dates, job tracking and how the customer paid',
              'नयाँ बिक्री बीजकको माथिल्लो भाग: ग्राहक, मिति, काम ट्र्याकिङ र भुक्तानी',
            ),
            steps: [
              [
                1,
                '{{Customer}}. Pick from your contacts, or leave {{Walk-in customer (no name)}} for a counter sale.',
                '{{Customer}}। सम्पर्कबाट छान्नुहोस्, वा काउन्टर बिक्रीका लागि {{Walk-in customer (no name)}} नै छोड्नुहोस्।',
              ],
              [
                2,
                '{{Transaction date (AD)}} is today unless you change it.',
                '{{Transaction date (AD)}} नबदलेसम्म आजको मिति रहन्छ।',
              ],
              [
                3,
                '{{Due date (AD)}}: leave it blank and Hisaab uses the customer’s credit days.',
                '{{Due date (AD)}}: खाली छोड्नुभयो भने Hisaab ले ग्राहकको उधारो दिन प्रयोग गर्छ।',
              ],
              [
                5,
                'Tick {{Track as a job (design, production, delivery)}} for work you’ll make and deliver later. See [Quotations and jobs](#quotation).',
                'पछि बनाएर दिने कामका लागि {{Track as a job (design, production, delivery)}} मा चिन्ह लगाउनुहोस्। [मूल्य प्रस्ताव र कामहरू](#quotation) हेर्नुहोस्।',
              ],
              [
                4,
                '{{Paid by}}: {{Cash}}, {{QR or cheque}}, or {{Not paid yet}}. If they paid now, Hisaab records the payment with the invoice, so you don’t need a separate receipt.',
                '{{Paid by}}: {{Cash}}, {{QR or cheque}}, वा {{Not paid yet}}। अहिले नै तिरेका छन् भने Hisaab ले भुक्तानी बीजकसँगै लेख्छ, छुट्टै प्राप्ति चाहिँदैन।',
              ],
            ],
          },
        ],
      },
      {
        id: 'lines',
        title: tx('Add products, discounts and VAT', 'वस्तु, छुट र VAT थप्नुहोस्'),
        blocks: [
          {
            fig: 'sale-lines',
            alt: tx(
              'The products section of an invoice with two lines, a line discount, a bill discount and VAT',
              'दुई लाइन, लाइन छुट, बिल छुट र VAT सहितको बीजकको वस्तु खण्ड',
            ),
            steps: [
              [
                1,
                '{{Product}}: start typing the name and pick it from the list (arrow keys and Enter work too). The price fills in by itself.',
                '{{Product}}: नाम लेख्न सुरु गर्नुहोस् र सूचीबाट छान्नुहोस् (एरो कुञ्जी र Enter ले पनि हुन्छ)। मूल्य आफैं भरिन्छ।',
              ],
              [2, '{{Quantity}}.', '{{Quantity}}।'],
              [
                3,
                '{{Unit}}: piece, pack, bag, whatever you set up for that product.',
                '{{Unit}}: थान, प्याक, बोरा, त्यो वस्तुका लागि जे राख्नुभएको छ।',
              ],
              [
                4,
                '{{Discount}} on one line. Use the small switch to give it as **%** or as **Rs**.',
                'एउटा लाइनमा {{Discount}}। सानो स्विचबाट **%** वा **रु.** मा दिनुहोस्।',
              ],
              [5, '{{Add line}} for the next product.', 'अर्को वस्तुका लागि {{Add line}}।'],
              [
                6,
                '{{Bill discount}}: a discount on the whole invoice, after the line discounts.',
                '{{Bill discount}}: लाइन छुटपछि पूरै बीजकमा दिइने छुट।',
              ],
              [
                7,
                '{{Add 13% VAT}} (VAT-registered companies only). Tick {{Prices include VAT}} if your prices already contain it. If you wrote a paper VAT bill, type its number in {{Physical VAT bill no.}}',
                '{{Add 13% VAT}} (VAT दर्ता भएका कम्पनी मात्र)। मूल्यमा VAT पहिल्यै छ भने {{Prices include VAT}} मा चिन्ह लगाउनुहोस्। कागजको VAT बिल लेख्नुभएको छ भने त्यसको नम्बर {{Physical VAT bill no.}} मा लेख्नुहोस्।',
              ],
              [
                8,
                'The totals. Check this matches what the customer expects to pay before you save.',
                'जम्मा रकम। सेभ गर्नुअघि ग्राहकले तिर्ने सोचेको रकमसँग मिल्छ कि जाँच्नुहोस्।',
              ],
            ],
          },
          {
            fig: 'sale-save',
            alt: tx(
              'The Notes box and Save draft button at the bottom of the invoice',
              'बीजकको तलको टिप्पणी बाकस र मस्यौदा राख्ने बटन',
            ),
            steps: [
              [
                null,
                'Add {{Notes}} if you want something printed on the invoice, like delivery instructions.',
                'बीजकमा केही छाप्नुपर्छ भने (जस्तै डेलिभरी निर्देशन) {{Notes}} थप्नुहोस्।',
              ],
              [2, 'Select {{Save draft}}, or press Ctrl Enter.', '{{Save draft}} छान्नुहोस्, वा Ctrl Enter थिच्नुहोस्।'],
            ],
          },
          {
            tip: tx(
              'Hisaab keeps what you’ve typed on this device while you work ({{Draft saved on this device}}). If the page closes or the internet drops, open the form again and your entries are still there.',
              'काम गर्दै गर्दा तपाईंले लेखेको कुरा Hisaab ले यही उपकरणमा राख्छ ({{Draft saved on this device}})। पेज बन्द भयो वा इन्टरनेट गयो भने फारम फेरि खोल्नुहोस्, लेखेको सबै त्यहीँ हुन्छ।',
            ),
          },
        ],
      },
      {
        id: 'post',
        title: tx('Check it, then post it', 'जाँच्नुहोस्, अनि प्रविष्ट गर्नुहोस्'),
        blocks: [
          {
            fig: 'sale-draft',
            alt: tx(
              'A saved draft invoice with the Post transaction button',
              'कारोबार प्रविष्ट गर्ने बटनसहितको सेभ भएको मस्यौदा बीजक',
            ),
            steps: [
              [
                1,
                '{{Draft transaction}}: read it once. Customer, quantities, prices, total.',
                '{{Draft transaction}}: एक पटक पढ्नुहोस्। ग्राहक, परिमाण, मूल्य, जम्मा।',
              ],
              [3, 'Something wrong? {{Edit draft}}.', 'केही गलत छ? {{Edit draft}}।'],
              [
                2,
                'All good? {{Post transaction}}. The invoice gets its number, stock goes down, and the customer’s balance goes up.',
                'सबै ठीक? {{Post transaction}}। बीजकले नम्बर पाउँछ, मौज्दात घट्छ, र ग्राहकको बाँकी रकम बढ्छ।',
              ],
            ],
          },
          {
            warn: tx(
              '**After posting, an invoice can’t be edited or deleted.** That is what makes the books trustworthy. If a posted invoice is wrong, make a return for it (see [Returns and mistakes](#return)) and issue a new one.',
              '**प्रविष्ट भएपछि बीजक सच्याउन वा मेटाउन मिल्दैन।** यसैले हिसाब भरपर्दो हुन्छ। प्रविष्ट बीजक गलत छ भने त्यसको फिर्ता बनाउनुहोस् ([फिर्ता र गल्ती](#return) हेर्नुहोस्) र नयाँ बीजक बनाउनुहोस्।',
            ),
          },
        ],
      },
      {
        id: 'print',
        title: tx('Print or send the invoice', 'बीजक छाप्नुहोस् वा पठाउनुहोस्'),
        blocks: [
          {
            fig: 'sale-posted',
            alt: tx(
              'A posted invoice with print, PDF, payment and return actions',
              'छाप्ने, PDF, भुक्तानी र फिर्ता विकल्पसहितको प्रविष्ट बीजक',
            ),
            steps: [
              [
                1,
                '{{Download PDF}} to send it on Viber, WhatsApp or email.',
                'Viber, WhatsApp वा इमेलमा पठाउन {{Download PDF}}।',
              ],
              [2, '{{Print (A4)}} for a paper copy.', 'कागजी प्रतिका लागि {{Print (A4)}}।'],
              [3, '{{Record payment}} when the customer pays later.', 'ग्राहकले पछि तिर्दा {{Record payment}}।'],
              [
                4,
                '{{Create return}} if goods come back. See [Sales return](#return).',
                'सामान फिर्ता आयो भने {{Create return}}। [बिक्री फिर्ता](#return) हेर्नुहोस्।',
              ],
            ],
          },
        ],
      },
      {
        id: 'receipt',
        title: tx('The customer pays', 'ग्राहकले तिर्छन्'),
        blocks: [
          {
            p: tx(
              'Use {{Record payment}} on the invoice or the customer’s statement, or {{Record receipt}} on the Overview.',
              'बीजक वा ग्राहक विवरणमा {{Record payment}}, वा अवलोकनमा {{Record receipt}} प्रयोग गर्नुहोस्।',
            ),
          },
          {
            fig: 'receipt-new',
            alt: tx('A new customer receipt matched to an invoice', 'बीजकसँग मिलाइएको नयाँ ग्राहक प्राप्ति'),
            steps: [
              [1, '{{Customer}}: who paid.', '{{Customer}}: कसले तिर्‍यो।'],
              [2, '{{Amount (NPR)}}: how much they handed over.', '{{Amount (NPR)}}: कति दिए।'],
              [3, '{{Paid with}}: cash, or {{QR, bank or cheque}}.', '{{Paid with}}: नगद, वा {{QR, bank or cheque}}।'],
              [
                4,
                '{{Invoice to settle (optional)}}: the invoice this money is for.',
                '{{Invoice to settle (optional)}}: यो पैसा कुन बीजकको हो।',
              ],
              [
                5,
                '{{Allocation amount}}: how much of the payment goes to that invoice. Anything left over stays as an advance in the customer’s name and can be used on their next invoice.',
                '{{Allocation amount}}: भुक्तानीको कति भाग त्यो बीजकमा जान्छ। बाँकी रकम ग्राहकको नाममा अग्रिमका रूपमा रहन्छ र अर्को बीजकमा प्रयोग गर्न सकिन्छ।',
              ],
              [
                null,
                '{{Save draft}}, check it, then {{Post transaction}}, the same as an invoice.',
                'बीजकमा जस्तै {{Save draft}}, जाँच्नुहोस्, अनि {{Post transaction}}।',
              ],
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'jobs',
    sections: [
      {
        id: 'quotation',
        title: tx('Quotation, advance and invoice', 'मूल्य प्रस्ताव, अग्रिम र बीजक'),
        blocks: [
          {
            p: tx(
              'For work that takes days (printing, tailoring, signboards, furniture), give the customer a quotation first, then track the job until pickup. Make a quotation the same way as an invoice: {{Sales}} → {{Quotation}}. A quotation doesn’t touch your books.',
              'केही दिन लाग्ने कामका लागि (छपाइ, सिलाइ, साइनबोर्ड, फर्निचर) पहिले ग्राहकलाई मूल्य प्रस्ताव दिनुहोस्, अनि सामान लैजाने बेलासम्म काम ट्र्याक गर्नुहोस्। मूल्य प्रस्ताव बीजक जस्तै बनाइन्छ: {{Sales}} → {{Quotation}}। मूल्य प्रस्तावले हिसाबमा केही असर गर्दैन।',
            ),
          },
          {
            fig: 'quotation',
            alt: tx(
              'A quotation with job status, advance payment and convert to invoice',
              'कामको अवस्था, अग्रिम भुक्तानी र बीजकमा बदल्ने विकल्पसहितको मूल्य प्रस्ताव',
            ),
            steps: [
              [
                4,
                '{{Job ticket}} prints a sheet for the workshop with the job and its details, without prices.',
                '{{Job ticket}} ले कारखानाका लागि काम र विवरणसहितको पाना मूल्यबिना छाप्छ।',
              ],
              [
                2,
                '{{Convert to invoice}} when the job is agreed or delivered. The lines are copied over; you only post it.',
                'काम पक्का भएपछि वा दिएपछि {{Convert to invoice}}। लाइनहरू आफैं सर्छन्; तपाईंले प्रविष्ट मात्र गर्ने हो।',
              ],
              [
                3,
                '{{Record advance payment}} if the customer pays something up front. It is used on the invoice automatically when you post it.',
                'ग्राहकले पहिल्यै केही तिरे भने {{Record advance payment}}। बीजक प्रविष्ट गर्दा यो आफैं मिलाइन्छ।',
              ],
              [1, '{{Job status}} shows where the work is.', '{{Job status}} ले काम कहाँ पुग्यो देखाउँछ।'],
            ],
          },
        ],
      },
      {
        id: 'board',
        title: tx('The Jobs board', 'कामहरूको बोर्ड'),
        blocks: [
          {
            fig: 'jobs',
            alt: tx('The Jobs board with columns for each stage of work', 'कामका हरेक चरणको स्तम्भसहितको कामहरूको बोर्ड'),
            steps: [
              [3, '{{New job invoice}} starts a new job.', '{{New job invoice}} ले नयाँ काम सुरु गर्छ।'],
              [
                1,
                'Each column is a stage: {{Received}}, {{Designing}}, {{In production}}, {{Ready for pickup}}.',
                'हरेक स्तम्भ एउटा चरण हो: {{Received}}, {{Designing}}, {{In production}}, {{Ready for pickup}}।',
              ],
              [
                2,
                '{{Move to …}} moves a job to the next stage. Call the customer when it reaches {{Ready for pickup}}.',
                '{{Move to …}} ले कामलाई अर्को चरणमा सार्छ। {{Ready for pickup}} मा पुगेपछि ग्राहकलाई फोन गर्नुहोस्।',
              ],
              [
                null,
                'Delivered jobs drop off the board. Tick {{Show delivered jobs}} to see them again.',
                'दिइसकेका काम बोर्डबाट हट्छन्। फेरि हेर्न {{Show delivered jobs}} मा चिन्ह लगाउनुहोस्।',
              ],
            ],
          },
        ],
      },
    ],
  },
];
