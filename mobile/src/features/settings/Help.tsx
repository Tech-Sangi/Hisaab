import { ScrollView, View } from 'react-native';
import { useApp } from '../../lib/session';
import { Sheet, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/* The website's "Getting started" tab, shortened for the phone. These steps really are in order. */
const steps: [string, string][] = [
  ['Set your company details and add warehouses.', 'कम्पनी विवरण र गोदाम थप्नुहोस्।'],
  ['Add or import products, customers, and suppliers.', 'वस्तु, ग्राहक र आपूर्तिकर्ता थप्नुहोस् वा आयात गर्नुहोस्।'],
  ['Enter opening balances and opening stock on the same cutover date. Do not include inventory in the opening journal; opening stock creates that ledger entry.', 'एउटै सुरुवात मितिमा खाताको मौज्दात र सामान राख्नुहोस्। सामानको मूल्य सुरु जर्नलमा नराख्नुहोस्; सुरु मौज्दातले स्वतः लेख्छ।'],
  ['Receive goods, record the supplier bill, and then sell from available stock.', 'सामान प्राप्ति, आपूर्तिकर्ता बीजक र उपलब्ध मौज्दातबाट बिक्री प्रविष्ट गर्नुहोस्।'],
  ['Allocate payments, reconcile your bank, and review reports before closing a period.', 'रकम मिलान, बैंक मिलान र प्रतिवेदन जाँचपछि अवधि बन्द गर्नुहोस्।'],
];

export function Help({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, colors } = useApp();
  return <Sheet visible={visible} onClose={onClose} title={t('Getting started', 'सुरुवात')}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
      <Txt weight="semibold">{t('Get your business into balance', 'व्यवसायको हिसाब मिलाउनुहोस्')}</Txt>
      {steps.map(([en, ne], i) => <View key={en} style={{ flexDirection: 'row', gap: space.md }}>
        <Txt weight="bold" numeric color={colors.forest} style={{ width: 18 }}>{i + 1}.</Txt>
        <Txt style={{ flex: 1 }}>{t(en, ne)}</Txt>
      </View>)}
      <Txt size="small" color={colors.muted}>{t('This release issues internal records. Live tax billing stays off until IRD requirements are verified.', 'यो संस्करणले आन्तरिक अभिलेख बनाउँछ। IRD आवश्यकता प्रमाणित नभएसम्म कर बीजक बन्द रहन्छ।')}</Txt>
      <Txt size="small" color={colors.muted}>{t('The website shows the same books. Importing products or contacts from a spreadsheet is done there, under Settings.', 'वेबसाइटमा पनि यही लेखा देखिन्छ। स्प्रेडसिटबाट वस्तु वा सम्पर्क आयात त्यहीँ सेटिङमा गरिन्छ।')}</Txt>
    </ScrollView>
  </Sheet>;
}
