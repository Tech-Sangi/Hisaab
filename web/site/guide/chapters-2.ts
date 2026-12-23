import { tx, type ChapterBody } from './types';

/* Chapters 5–13. */
export const CHAPTERS_2: ChapterBody[] = [
  {
    slug: 'buying',
    sections: [
      {
        id: 'purchases',
        title: tx('The four buying records', 'खरिदका चार अभिलेख'),
        blocks: [
          {
            p: tx(
              'Buying has up to four records, one for each thing that happens in real life. Small shops often use only the last three.',
              'खरिदमा बढीमा चार अभिलेख हुन्छन्, वास्तविक जीवनमा हुने हरेक घटनाका लागि एउटा। साना पसलले प्रायः पछिल्ला तीन मात्र प्रयोग गर्छन्।',
            ),
          },
          {
            fig: 'purchases',
            alt: tx('The Purchases page with the purchase record buttons', 'खरिद अभिलेखका बटनसहितको खरिद पेज'),
            steps: [
              [
                1,
                '{{New purchase order}}: what you asked the supplier for. Optional, and it doesn’t touch your books.',
                '{{New purchase order}}: आपूर्तिकर्तासँग के मागियो। वैकल्पिक हो, र हिसाबमा असर गर्दैन।',
              ],
              [
                2,
                '{{Goods receipt}}: the goods arrived. Stock goes up.',
                '{{Goods receipt}}: सामान आइपुग्यो। मौज्दात बढ्छ।',
              ],
              [
                3,
                '{{Supplier bill}}: the supplier’s invoice. Now you owe them.',
                '{{Supplier bill}}: आपूर्तिकर्ताको बीजक। अब तपाईंले तिर्न बाँकी हुन्छ।',
              ],
              [4, '{{Supplier payment}}: you paid them.', '{{Supplier payment}}: तपाईंले तिर्नुभयो।'],
            ],
          },
          {
            p: tx(
              '{{Purchase return}} is for goods you send back. See [Refund the customer](#refund) for how refunds work.',
              'फिर्ता पठाउने सामानका लागि {{Purchase return}} हो। फिर्ता रकम कसरी हुन्छ भन्ने [ग्राहकलाई फिर्ता](#refund) मा हेर्नुहोस्।',
            ),
          },
        ],
      },
      {
        id: 'grn',
        title: tx('Goods arrive', 'सामान आइपुग्छ'),
        blocks: [
          {
            fig: 'goods-receipt',
            alt: tx(
              'A goods receipt with supplier, warehouse and product lines',
              'आपूर्तिकर्ता, गोदाम र वस्तु लाइनसहितको सामान प्राप्ति',
            ),
            steps: [
              [1, '{{Supplier}}: who delivered.', '{{Supplier}}: कसले ल्यायो।'],
              [2, '{{Warehouse}}: where you put the goods.', '{{Warehouse}}: सामान कहाँ राख्नुभयो।'],
              [
                3,
                '{{Product}}: what arrived, with the quantity you counted, not the quantity ordered.',
                '{{Product}}: के आयो, अर्डर गरेको होइन, गनेर पाएको परिमाणसहित।',
              ],
              [4, '{{Unit}}: for example carton, or single pieces.', '{{Unit}}: जस्तै कार्टुन, वा एक-एक थान।'],
              [
                5,
                '{{Unit price}}: what you pay per unit. This is used to work out your profit.',
                '{{Unit price}}: प्रति एकाइ तिर्ने मूल्य। यसैबाट नाफा निकालिन्छ।',
              ],
            ],
          },
        ],
      },
      {
        id: 'bill',
        title: tx('Enter the supplier’s bill', 'आपूर्तिकर्ताको बीजक लेख्नुहोस्'),
        blocks: [
          {
            fig: 'bill',
            alt: tx('A supplier bill form', 'आपूर्तिकर्ता बीजक फारम'),
            steps: [
              [1, '{{Supplier}}.', '{{Supplier}}।'],
              [
                3,
                '{{Due date (AD)}}: when you have to pay. It shows on the Overview under {{Supplier payments}}.',
                '{{Due date (AD)}}: कहिले तिर्नुपर्छ। यो अवलोकनमा {{Supplier payments}} मुनि देखिन्छ।',
              ],
              [
                2,
                '{{Original document}}: the goods receipt this bill is for. The bill covers the whole delivery, so stock isn’t counted twice.',
                '{{Original document}}: यो बीजक कुन सामान प्राप्तिको हो। बीजकले पूरै डेलिभरी समेट्छ, त्यसैले मौज्दात दोहोरो गनिँदैन।',
              ],
            ],
          },
          {
            tip: tx(
              'Quicker: open the posted goods receipt and select {{Create supplier bill}}. The supplier, products and prices are filled in for you.',
              'छिटो तरिका: प्रविष्ट भएको सामान प्राप्ति खोलेर {{Create supplier bill}} छान्नुहोस्। आपूर्तिकर्ता, वस्तु र मूल्य आफैं भरिन्छन्।',
            ),
          },
        ],
      },
      {
        id: 'pay',
        title: tx('Pay the supplier', 'आपूर्तिकर्तालाई तिर्नुहोस्'),
        blocks: [
          {
            fig: 'payment',
            alt: tx('A supplier payment form', 'आपूर्तिकर्ता भुक्तानी फारम'),
            steps: [
              [1, '{{Supplier}}: who you paid.', '{{Supplier}}: कसलाई तिर्नुभयो।'],
              [2, '{{Amount (NPR)}}.', '{{Amount (NPR)}}।'],
              [3, '{{Paid from}}: cash or your bank or QR account.', '{{Paid from}}: नगद, वा बैंक वा QR खाता।'],
              [
                4,
                '{{Invoice to settle (optional)}}: which of their bills this pays.',
                '{{Invoice to settle (optional)}}: यसले उनको कुन बीजक तिर्छ।',
              ],
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'returns',
    sections: [
      {
        id: 'return',
        title: tx('Sales return', 'बिक्री फिर्ता'),
        blocks: [
          {
            p: tx(
              'Posted records are never changed or deleted. Instead, you add a record that undoes them. Both stay in the history, so anyone can see what happened and when.',
              'प्रविष्ट अभिलेख कहिल्यै बदलिँदैनन् वा मेटिँदैनन्। बरु तिनलाई उल्टाउने नयाँ अभिलेख थपिन्छ। दुवै इतिहासमा रहन्छन्, त्यसैले के र कहिले भयो सबैले देख्न सक्छन्।',
            ),
          },
          {
            p: tx(
              'On the posted invoice, select {{Create return}}, choose the items and quantities that came back, add a reason, then save and post. Stock goes back up, and the customer owes less.',
              'प्रविष्ट बीजकमा {{Create return}} छान्नुहोस्, फिर्ता आएका वस्तु र परिमाण छान्नुहोस्, कारण लेख्नुहोस्, अनि सेभ गरेर प्रविष्ट गर्नुहोस्। मौज्दात फेरि बढ्छ, र ग्राहकको बाँकी घट्छ।',
            ),
          },
          {
            fig: 'return',
            alt: tx('A posted sales return with a refund button', 'रकम फिर्ता बटनसहितको प्रविष्ट बिक्री फिर्ता'),
            steps: [
              [
                1,
                '{{View original}} opens the invoice this return belongs to.',
                '{{View original}} ले यो फिर्ता कुन बीजकको हो त्यो खोल्छ।',
              ],
              [
                2,
                'If the customer already paid, select {{Refund customer}} to give the money back.',
                'ग्राहकले पहिल्यै तिरेका छन् भने पैसा फिर्ता दिन {{Refund customer}} छान्नुहोस्।',
              ],
            ],
          },
        ],
      },
      {
        id: 'refund',
        title: tx('Refund the customer', 'ग्राहकलाई रकम फिर्ता'),
        blocks: [
          {
            fig: 'refund',
            alt: tx('The refund form for a sales return', 'बिक्री फिर्ताको रकम फिर्ता फारम'),
            steps: [
              [
                1,
                '{{Refund to customer}}: Hisaab fills in the customer and the return for you.',
                '{{Refund to customer}}: ग्राहक र फिर्ता Hisaab आफैं भर्छ।',
              ],
              [
                2,
                '{{Amount (NPR)}}: you can’t refund more than the return is worth.',
                '{{Amount (NPR)}}: फिर्ताको मूल्यभन्दा बढी रकम फिर्ता दिन मिल्दैन।',
              ],
              [
                3,
                '{{Paid from}}: the cash drawer or the account the money leaves from.',
                '{{Paid from}}: पैसा निस्कने क्यास ड्रअर वा खाता।',
              ],
            ],
          },
          {
            p: tx(
              'Goods going back to a supplier work the same way: open the goods receipt, select {{Create return}}, then {{Record supplier refund}} when they pay you back. Only owners and accountants can record refunds.',
              'आपूर्तिकर्तालाई सामान फिर्ता पठाउँदा पनि यसै गरी: सामान प्राप्ति खोलेर {{Create return}} छान्नुहोस्, अनि उनले पैसा फिर्ता दिँदा {{Record supplier refund}}। रकम फिर्ता मालिक र लेखापालले मात्र लेख्न सक्छन्।',
            ),
          },
        ],
      },
      {
        id: 'reverse',
        title: tx('Undo a payment entered by mistake', 'गल्तीले लेखिएको भुक्तानी उल्टाउनुहोस्'),
        blocks: [
          {
            fig: 'reverse',
            alt: tx('A posted receipt with the Reverse payment button', 'भुक्तानी उल्टाउने बटनसहितको प्रविष्ट प्राप्ति'),
            steps: [
              [
                1,
                'Open the receipt or payment and select {{Reverse payment}}. Use this when a cheque bounced or the payment was entered by mistake. After you confirm, the money comes off your cash or bank balance today, and any invoice it paid becomes due again. Only owners and accountants see this button.',
                'प्राप्ति वा भुक्तानी खोलेर {{Reverse payment}} छान्नुहोस्। चेक बाउन्स भएमा वा गल्तीले लेखिएमा यो प्रयोग गर्नुहोस्। पक्का गरेपछि रकम आजको नगद वा बैंक मौज्दातबाट घट्छ, र त्यसले तिरेको बीजक फेरि बाँकी हुन्छ। यो बटन मालिक र लेखापालले मात्र देख्छन्।',
              ],
              [
                2,
                'If the payment is right but wasn’t matched to an invoice (it is sitting as an advance), don’t reverse it. Use {{Allocate an advance}} to set it against the invoice it was meant for.',
                'भुक्तानी ठीक छ तर बीजकसँग मिलाइएको छैन (अग्रिमका रूपमा बसेको छ) भने नउल्टाउनुहोस्। जुन बीजकका लागि थियो त्यसमा मिलाउन {{Allocate an advance}} प्रयोग गर्नुहोस्।',
              ],
            ],
          },
          {
            warn: tx(
              '**Wrong invoice?** Make a full return for it, then a new, correct invoice. Never post a second invoice “to cancel” the first one.',
              '**बीजक गलत भयो?** त्यसको पूरै फिर्ता बनाउनुहोस्, अनि नयाँ सही बीजक बनाउनुहोस्। पहिलोलाई “रद्द गर्न” दोस्रो बीजक कहिल्यै प्रविष्ट नगर्नुहोस्।',
            ),
          },
        ],
      },
    ],
  },
  {
    slug: 'stock',
    sections: [
      {
        id: 'inventory',
        title: tx('The Inventory page', 'मौज्दात पेज'),
        blocks: [
          {
            p: tx(
              'Stock changes by itself when you post sales, goods receipts and returns. Use {{Inventory}} for everything else.',
              'बिक्री, सामान प्राप्ति र फिर्ता प्रविष्ट गर्दा मौज्दात आफैं बदलिन्छ। बाँकी सबैका लागि {{Inventory}} प्रयोग गर्नुहोस्।',
            ),
          },
          {
            fig: 'inventory',
            alt: tx('The Inventory page with stock actions and product list', 'मौज्दातका काम र वस्तु सूचीसहितको मौज्दात पेज'),
            steps: [
              [
                1,
                '{{Receive stock}}: goods arrived (the same as a goods receipt).',
                '{{Receive stock}}: सामान आयो (सामान प्राप्ति जस्तै)।',
              ],
              [
                3,
                '{{Transfer stock}}: move goods from one warehouse to another.',
                '{{Transfer stock}}: सामान एउटा गोदामबाट अर्कोमा सार्नुहोस्।',
              ],
              [
                2,
                '{{Adjust stock}}: after a count, when the shelf doesn’t match the screen. Breakage, expiry and lost goods go here too, with a reason.',
                '{{Adjust stock}}: गन्दा र्‍याकमा र स्क्रिनमा फरक भएमा। फुटेको, म्याद सकिएको र हराएको सामान पनि कारणसहित यहीँ लेखिन्छ।',
              ],
              [
                4,
                'Tick {{Low stock only}} to see what needs reordering.',
                'के अर्डर गर्नुपर्छ हेर्न {{Low stock only}} मा चिन्ह लगाउनुहोस्।',
              ],
              [
                null,
                'Starting out with goods already on the shelf? Use {{Opening stock}} once, with what you counted on day one.',
                'र्‍याकमा पहिल्यै सामान छ? पहिलो दिन गनेको परिमाणसहित एक पटक {{Opening stock}} प्रयोग गर्नुहोस्।',
              ],
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'money',
    sections: [
      {
        id: 'accounting',
        title: tx('Money in and out', 'आएको र गएको पैसा'),
        blocks: [
          {
            fig: 'accounting',
            alt: tx(
              'The Accounting page in Simple style with money tiles and a list of payments',
              'सरल शैलीमा रकमका टाइल र भुक्तानी सूचीसहितको लेखा पेज',
            ),
            steps: [
              [
                3,
                '{{Record expense}} for rent, electricity, salaries, tea for the shop, anything you pay that isn’t stock.',
                'भाडा, बिजुली, तलब, पसलको चिया, मौज्दात बाहेक जे तिर्नुहुन्छ त्यसका लागि {{Record expense}}।',
              ],
              [
                1,
                'How much is in cash and in the bank or QR account right now.',
                'अहिले नगदमा र बैंक वा QR खातामा कति छ।',
              ],
              [
                2,
                'Filter the list: {{All}}, {{Cash}} or {{QR & cheque}}. Use {{Cash}} at closing time to check the drawer.',
                'सूची छान्नुहोस्: {{All}}, {{Cash}} वा {{QR & cheque}}। पसल बन्द गर्दा ड्रअर जाँच्न {{Cash}} प्रयोग गर्नुहोस्।',
              ],
            ],
          },
          {
            fig: 'expense',
            alt: tx('The expense form', 'खर्च फारम'),
            steps: [
              [1, '{{Amount (NPR)}}.', '{{Amount (NPR)}}।'],
              [2, '{{Paid from}}: cash or bank.', '{{Paid from}}: नगद वा बैंक।'],
              [
                3,
                '{{Expense category}}: {{Operating expenses}}, {{Rent and utilities}} or {{Transport and delivery}}, so the profit report shows where money goes.',
                '{{Expense category}}: {{Operating expenses}}, {{Rent and utilities}} वा {{Transport and delivery}}, ताकि नाफाको प्रतिवेदनले पैसा कहाँ गयो देखाओस्।',
              ],
            ],
          },
        ],
      },
      {
        id: 'reports',
        title: tx('Reports', 'प्रतिवेदन'),
        blocks: [
          {
            fig: 'reports',
            alt: tx('The Reports page with the report list and date range', 'प्रतिवेदन सूची र मिति अवधिसहितको प्रतिवेदन पेज'),
            steps: [
              [
                null,
                'Pick a report from the list on the left (the arrow keys move through it). The ones most owners use: {{Profit & loss}} (what you earned minus what it cost; profit isn’t the same as cash, because a sale on credit is profit today but cash only when the customer pays), {{Cash flow}} (where the cash came from and went), {{Receivables aging}} (who owes you, by how late), {{Payables aging}} (who you owe), and {{Inventory valuation}} and {{Product margins}} (what your stock is worth and what you earn on each product).',
                'बायाँको सूचीबाट प्रतिवेदन छान्नुहोस् (एरो कुञ्जीले पनि सर्छ)। धेरै मालिकले प्रयोग गर्ने: {{Profit & loss}} (कमाइबाट लागत घटाएर; नाफा र नगद एउटै होइन, किनकि उधारो बिक्री आज नाफा हो तर नगद ग्राहकले तिरेपछि मात्र), {{Cash flow}} (नगद कहाँबाट आयो र कहाँ गयो), {{Receivables aging}} (कसले कति ढिलो गरी तिर्न बाँकी छ), {{Payables aging}} (तपाईंले कसलाई तिर्न बाँकी), र {{Inventory valuation}} तथा {{Product margins}} (मौज्दातको मूल्य र हरेक वस्तुमा कति कमाइ)।',
              ],
              [
                2,
                '{{From (AD)}} and {{To (AD)}}: the period. The fiscal year runs from 1 Shrawan to the end of Asar.',
                '{{From (AD)}} र {{To (AD)}}: अवधि। आर्थिक वर्ष साउन १ देखि असार मसान्तसम्म हुन्छ।',
              ],
              [4, '{{Print}} for a paper copy.', 'कागजी प्रतिका लागि {{Print}}।'],
              [
                3,
                '{{Export CSV}} to open it in Excel or send it to your accountant.',
                'Excel मा खोल्न वा लेखापाललाई पठाउन {{Export CSV}}।',
              ],
            ],
          },
        ],
      },
      {
        id: 'insights',
        title: tx('Ask a question', 'प्रश्न सोध्नुहोस्'),
        blocks: [
          {
            p: tx(
              '{{Insights}} answers questions about your own books in plain words. It only appears if it is turned on for your company.',
              '{{Insights}} ले तपाईंकै हिसाबबारेका प्रश्नको जवाफ सरल भाषामा दिन्छ। कम्पनीका लागि खुला गरिएको छ भने मात्र देखिन्छ।',
            ),
          },
          {
            fig: 'insights',
            alt: tx(
              'The Insights page with a question box and suggested questions',
              'प्रश्न बाकस र सुझाइएका प्रश्नसहितको अन्तर्दृष्टि पेज',
            ),
            steps: [
              [
                1,
                'Type {{Your business question}}, for example “Which product made the most profit last month?”',
                '{{Your business question}} लेख्नुहोस्, जस्तै “गएको महिना कुन वस्तुले सबैभन्दा धेरै नाफा दियो?”',
              ],
              [2, 'Or select one of the suggested questions.', 'वा सुझाइएका प्रश्नमध्ये एउटा छान्नुहोस्।'],
              [
                3,
                '{{Signals worth your attention}}: things Hisaab noticed, such as a customer who has stopped paying on time.',
                '{{Signals worth your attention}}: Hisaab ले देखेका कुरा, जस्तै समयमा तिर्न छोडेका ग्राहक।',
              ],
            ],
          },
          {
            tip: tx(
              'Treat the answers as a starting point. The reports are the official figures.',
              'जवाफलाई सुरुवातका रूपमा लिनुहोस्। आधिकारिक तथ्याङ्क प्रतिवेदनमा हुन्छ।',
            ),
          },
        ],
      },
    ],
  },
  {
    slug: 'safety',
    sections: [
      {
        id: 'backup',
        title: tx('Back up to Excel', 'एक्सेलमा ब्याकअप'),
        blocks: [
          { p: tx('Select {{Excel backup}} on the Overview.', 'अवलोकनमा {{Excel backup}} छान्नुहोस्।') },
          {
            fig: 'backup',
            alt: tx('The Excel backup window', 'एक्सेल ब्याकअप विन्डो'),
            narrow: true,
            steps: [
              [
                1,
                '{{Download Excel file}} saves everything (contacts, products, transactions) into one file. Do this at least once a week and keep the file somewhere other than the shop computer.',
                '{{Download Excel file}} ले सबै (सम्पर्क, वस्तु, कारोबार) एउटै फाइलमा राख्छ। हप्तामा कम्तीमा एक पटक गर्नुहोस् र फाइल पसलको कम्प्युटरबाहेक अरू ठाउँमा राख्नुहोस्।',
              ],
              [
                2,
                '{{Keep a file on this computer updated}}: choose a file once, and Hisaab refreshes it every hour or every 24 hours while the app is open. This needs a browser that allows it, such as Chrome or Edge on a computer.',
                '{{Keep a file on this computer updated}}: एक पटक फाइल छान्नुहोस्, एप खुला रहँदा Hisaab ले हरेक घण्टा वा २४ घण्टामा अद्यावधिक गर्छ। यसका लागि अनुमति दिने ब्राउजर चाहिन्छ, जस्तै कम्प्युटरमा Chrome वा Edge।',
              ],
            ],
          },
        ],
      },
      {
        id: 'lock',
        title: tx('Close a month or year', 'महिना वा वर्ष बन्द गर्नुहोस्'),
        blocks: [
          {
            p: tx(
              'When your accountant has checked a period, lock it, so nobody can post anything dated inside it by accident. {{Settings}} → {{Fiscal periods}}.',
              'लेखापालले कुनै अवधि जाँचिसकेपछि त्यसलाई बन्द गर्नुहोस्, ताकि त्यस भित्रको मितिमा कसैले भुलवश केही प्रविष्ट नगरोस्। {{Settings}} → {{Fiscal periods}}।',
            ),
          },
          {
            fig: 'periods',
            alt: tx('The Fiscal periods tab with the lock date', 'बन्द मितिसहितको लेखा अवधि ट्याब'),
            steps: [
              [
                1,
                '{{Lock through (AD)}}: the last day to lock, for example the last day of Asar.',
                '{{Lock through (AD)}}: बन्द गर्ने अन्तिम दिन, जस्तै असार मसान्त।',
              ],
              [
                2,
                'Tick the box to confirm you reviewed the reports for that period.',
                'त्यो अवधिका प्रतिवेदन जाँचेको पक्का गर्न बाकसमा चिन्ह लगाउनुहोस्।',
              ],
              [
                3,
                'Select {{Lock period}}. A lock can’t be undone in the app, so check the date twice.',
                '{{Lock period}} छान्नुहोस्। एपमा बन्द गरेको फिर्ता गर्न मिल्दैन, त्यसैले मिति दुई पटक जाँच्नुहोस्।',
              ],
            ],
          },
        ],
      },
      {
        id: 'account',
        title: tx('My account: password, language and look', 'मेरो खाता: पासवर्ड, भाषा र देखावट'),
        blocks: [
          {
            fig: 'account',
            alt: tx(
              'The My account tab with appearance, language and password',
              'देखावट, भाषा र पासवर्डसहितको मेरो खाता ट्याब',
            ),
            steps: [
              [
                3,
                '{{Appearance}}: {{Light}}, {{Dark}}, or {{Match device}}.',
                '{{Appearance}}: {{Light}}, {{Dark}}, वा {{Match device}}।',
              ],
              [
                2,
                '{{Language}}: {{English}} or {{नेपाली}}. This only changes your own screen. Alt L switches it from anywhere.',
                '{{Language}}: {{English}} वा {{नेपाली}}। यसले तपाईंको आफ्नै स्क्रिन मात्र बदल्छ। जहाँबाट पनि Alt L ले बदल्छ।',
              ],
              [
                1,
                '{{Change your password}}. Do this after your first sign-in, and whenever someone leaves the business.',
                '{{Change your password}}। पहिलो साइन इनपछि, र कोही व्यवसाय छोडेर जाँदा पासवर्ड बदल्नुहोस्।',
              ],
            ],
          },
          {
            p: tx(
              'Owners can see who changed what in {{Settings}} → {{Audit history}}.',
              'कसले के बदल्यो भनेर मालिकले {{Settings}} → {{Audit history}} मा हेर्न सक्छन्।',
            ),
          },
        ],
      },
    ],
  },
  {
    slug: 'roles',
    sections: [
      {
        id: 'roles',
        title: tx('Roles', 'भूमिकाहरू'),
        blocks: [
          {
            p: tx(
              'Each staff member has one role. Pick the smallest role that lets them do their job.',
              'हरेक कर्मचारीको एउटा भूमिका हुन्छ। उनको काम गर्न पुग्ने सबैभन्दा सानो भूमिका छान्नुहोस्।',
            ),
          },
          { roles: true },
        ],
      },
    ],
  },
  {
    slug: 'keyboard',
    sections: [
      {
        id: 'palette',
        title: tx('Find anything with Ctrl K', 'Ctrl K ले जे पनि खोज्नुहोस्'),
        blocks: [
          {
            p: tx(
              'Press Ctrl K (⌘ K on a Mac) anywhere in the app. Type a few letters of a page (“reports”), an action (“expense”), a customer, a product, or a bill number, then press Enter. The up and down arrows move through the results; Esc closes it. You can also select the Ctrl K hint in the search bar.',
              'एपमा जहाँ पनि Ctrl K (Mac मा ⌘ K) थिच्नुहोस्। पेज (“reports”), काम (“expense”), ग्राहक, वस्तु वा बीजक नम्बरका केही अक्षर लेखेर Enter थिच्नुहोस्। माथि र तलको एरोले नतिजामा सार्छ; Esc ले बन्द गर्छ। खोज पट्टीको Ctrl K चिन्ह छानेर पनि खोल्न सकिन्छ।',
            ),
          },
          {
            tip: tx(
              'Press n to start something new (a sale, receipt, purchase or expense) and ? to see every shortcut.',
              'नयाँ कुरा (बिक्री, प्राप्ति, खरिद वा खर्च) सुरु गर्न n थिच्नुहोस्, र सबै सर्टकट हेर्न ? थिच्नुहोस्।',
            ),
          },
        ],
      },
      {
        id: 'shortcuts',
        title: tx('All shortcuts', 'सबै सर्टकट'),
        blocks: [
          {
            p: tx(
              'Shortcuts never fire while you are typing in a field, so they can’t change your entries by accident.',
              'फिल्डमा लेख्दै गर्दा सर्टकट चल्दैनन्, त्यसैले भुलवश तपाईंको लेखाइ बदलिँदैन।',
            ),
          },
          { shortcuts: true },
        ],
      },
      {
        id: 'a11y',
        title: tx('Screen readers and other help', 'स्क्रिन रिडर र अन्य सहयोग'),
        blocks: [
          {
            p: tx(
              'Every page starts with a “Skip to content” link. When you move to another page, focus goes to its heading and the page name is read out. Tabs (Settings, Reports, Accounting, statements) move with the left and right arrows. Dialogs keep focus inside them and return it to where you were when they close.',
              'हरेक पेज “Skip to content” लिङ्कबाट सुरु हुन्छ। अर्को पेजमा जाँदा फोकस त्यसको शीर्षकमा पुग्छ र पेजको नाम पढिन्छ। ट्याबहरू (सेटिङ, प्रतिवेदन, लेखा, विवरण) दायाँ-बायाँ एरोले सर्छन्। संवाद खुला हुँदा फोकस भित्रै रहन्छ र बन्द हुँदा तपाईं जहाँ हुनुहुन्थ्यो त्यहीँ फर्कन्छ।',
            ),
          },
          {
            p: tx(
              'Text and buttons meet WCAG AA contrast in both light and dark mode. If you prefer less movement, turn on “reduce motion” in your phone or computer settings and Hisaab stops its animations.',
              'उज्यालो र अँध्यारो दुवै मोडमा अक्षर र बटनले WCAG AA कन्ट्रास्ट पूरा गर्छन्। कम चलायमान मन पर्छ भने फोन वा कम्प्युटरको सेटिङमा “reduce motion” खोल्नुहोस्, Hisaab का एनिमेसन रोकिन्छन्।',
            ),
          },
        ],
      },
    ],
  },
  {
    slug: 'glossary',
    sections: [{ id: 'words', title: tx('Glossary', 'शब्दावली'), blocks: [{ glossary: true }] }],
  },
  {
    slug: 'faq',
    sections: [
      {
        id: 'answers',
        title: tx('Quick answers', 'छोटा जवाफ'),
        blocks: [
          {
            faq: [
              [
                tx('A bar at the top says “You are offline”.', 'माथि “इन्टरनेट छैन” भन्ने पट्टी देखियो।'),
                tx(
                  'The internet dropped. Keep typing: drafts are kept on this device. You can post once the connection is back. Figures on screen may be a few minutes old until then.',
                  'इन्टरनेट गयो। लेख्दै गर्नुहोस्: मस्यौदा यही उपकरणमा सुरक्षित हुन्छ। जडान फर्केपछि प्रविष्ट गर्न सकिन्छ। त्यतिन्जेल स्क्रिनका तथ्याङ्क केही मिनेट पुराना हुन सक्छन्।',
                ),
              ],
              [
                tx('I was sent back to the sign-in page.', 'म साइन इन पेजमा फर्काइएँ।'),
                tx(
                  'For safety, Hisaab signs you out after a while. Sign in again. Anything you were typing in a form is still saved on the device.',
                  'सुरक्षाका लागि Hisaab ले केही समयपछि साइन आउट गर्छ। फेरि साइन इन गर्नुहोस्। फारममा लेख्दै गरेको कुरा उपकरणमा सुरक्षित नै हुन्छ।',
                ),
              ],
              [
                tx('I can’t find a button that’s in this guide.', 'यो गाइडमा भएको बटन भेटिनँ।'),
                tx(
                  'Your role probably doesn’t include it (see [Who can do what](#roles)), or your company uses the {{Simple}} accounting style. Ask the owner. Ctrl K also finds every page and action you are allowed to use.',
                  'सम्भवतः तपाईंको भूमिकामा त्यो पर्दैन ([कसले के गर्न सक्छ](#roles) हेर्नुहोस्), वा कम्पनीले {{Simple}} लेखा शैली प्रयोग गर्छ। मालिकलाई सोध्नुहोस्। Ctrl K ले पनि तपाईंले प्रयोग गर्न पाउने सबै पेज र काम भेट्टाउँछ।',
                ),
              ],
              [
                tx('The invoice total looks wrong.', 'बीजकको जम्मा गलत देखिन्छ।'),
                tx(
                  'Check, in this order: the unit (pack or piece), line discounts set to % instead of Rs, the bill discount, and whether {{Prices include VAT}} should be ticked.',
                  'यस क्रममा जाँच्नुहोस्: एकाइ (प्याक वा थान), लाइन छुट रु. को सट्टा % मा भएको, बिल छुट, र {{Prices include VAT}} मा चिन्ह लगाउनुपर्ने हो कि।',
                ),
              ],
              [
                tx('Hisaab won’t let me post.', 'Hisaab ले प्रविष्ट गर्न दिँदैन।'),
                tx(
                  'The message on screen says why and what to change. Common reasons: the date is inside a locked period, there isn’t enough stock in that warehouse, or a required field is empty.',
                  'स्क्रिनको सन्देशले कारण र के बदल्ने भन्छ। सामान्य कारण: मिति बन्द अवधिभित्र छ, त्यो गोदाममा पर्याप्त मौज्दात छैन, वा आवश्यक फिल्ड खाली छ।',
                ),
              ],
              [
                tx('Can I delete a posted invoice?', 'प्रविष्ट बीजक मेटाउन सकिन्छ?'),
                tx(
                  'No. Make a return for it. See [Returns and mistakes](#return).',
                  'सकिँदैन। त्यसको फिर्ता बनाउनुहोस्। [फिर्ता र गल्ती](#return) हेर्नुहोस्।',
                ),
              ],
              [
                tx('Where are my dates in Bikram Sambat?', 'बिक्रम संवत्‌मा मिति कहाँ छ?'),
                tx(
                  'Select {{AD}} in the top bar to switch to {{BS}}. Invoice numbers already use the Nepali fiscal year, for example INV-2083/84-00024.',
                  '{{BS}} मा बदल्न माथिको पट्टीमा {{AD}} छान्नुहोस्। बीजक नम्बरमा पहिल्यै नेपाली आर्थिक वर्ष हुन्छ, जस्तै INV-2083/84-00024।',
                ),
              ],
            ],
          },
        ],
      },
    ],
  },
];
