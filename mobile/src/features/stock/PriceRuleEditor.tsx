import { View } from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Button, Field, IconButton, Segmented, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import type { Method, Tier } from './pricing';

type Problems = { rows: Record<number, { min?: [string, string]; price?: [string, string] }>; list: [string, string] | null };

/* "How is it priced on invoices?": one price, by size (area) or by quantity (tiers), as on the website's product form. */
export function PriceRuleEditor({ method, onMethod, areaUnit, onAreaUnit, tiers, onTiers, unit, problems, showProblems }: {
  method: Method; onMethod: (m: Method) => void; areaUnit: 'sqft' | 'sqm'; onAreaUnit: (u: 'sqft' | 'sqm') => void;
  tiers: Tier[]; onTiers: (t: Tier[]) => void; unit: string; problems: Problems; showProblems: boolean;
}) {
  const { t, colors } = useApp();
  const say = (p?: [string, string] | null) => p && showProblems ? t(p[0], p[1]) : undefined;
  const set = (i: number, patch: Partial<Tier>) => onTiers(tiers.map((x, j) => j === i ? { ...x, ...patch } : x));
  return <View style={{ gap: space.md }}>
    <Segmented label={t('How is it priced on invoices?', 'बीजकमा मूल्य कसरी लाग्छ?')} value={method} onChange={onMethod}
      options={[{ value: 'fixed', label: t('One price', 'एउटै मूल्य') }, { value: 'area', label: t('By size', 'नाप अनुसार') }, { value: 'tiers', label: t('By quantity', 'परिमाण अनुसार') }]}/>
    {method === 'fixed' && <Txt size="small" color={colors.muted}>{t('The sale price is filled in on each invoice line.', 'हरेक बीजक लाइनमा बिक्री मूल्य आफैं भरिन्छ।')}</Txt>}
    {method === 'area' && <>
      <Txt size="small" color={colors.muted}>{t('For flex, banners, vinyl and boards. On the invoice you type width and height; the quantity is worked out and charged at the rate above.', 'फ्लेक्स, ब्यानर, भिनाइल र बोर्डका लागि। बीजकमा चौडाइ र उचाइ लेख्दा परिमाण आफैं निस्कन्छ।')}</Txt>
      <Segmented label={t('Charged per', 'दर')} value={areaUnit} onChange={onAreaUnit}
        options={[{ value: 'sqft', label: t('Square foot (ft or inches)', 'वर्ग फुट (फुट वा इन्च)') }, { value: 'sqm', label: t('Square metre (m or cm)', 'वर्ग मिटर (मिटर वा सेमी)') }]}/>
    </>}
    {method === 'tiers' && <>
      <Txt size="small" color={colors.muted}>{t('For cards, flyers and other runs that get cheaper in bulk. The invoice picks the price for the quantity entered.', 'कार्ड, पर्चा जस्ता थोकमा सस्तो हुने कामका लागि। बीजकले परिमाण अनुसार मूल्य छान्छ।')}</Txt>
      {tiers.map((tier, i) => <View key={i} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label={`${t('From quantity', 'परिमाणदेखि')} (${unit})`} accessibilityLabel={`${t('From quantity', 'परिमाणदेखि')} ${i + 1}`} keyboardType="decimal-pad" value={tier.min_quantity}
            onChangeText={v => set(i, { min_quantity: v })} error={say(problems.rows[i]?.min)}/>
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('Price each (Rs.)', 'प्रति एकाइ (रु.)')} accessibilityLabel={`${t('Price each', 'प्रति एकाइ')} ${i + 1}`} keyboardType="decimal-pad" value={tier.unit_price}
            onChangeText={v => set(i, { unit_price: v })} error={say(problems.rows[i]?.price)}/>
        </View>
        <View style={{ paddingTop: 22, opacity: tiers.length === 1 ? 0.35 : 1 }}>
          <IconButton label={`${t('Remove quantity price', 'परिमाण मूल्य हटाउनुहोस्')} ${i + 1}`} onPress={() => { if (tiers.length > 1) onTiers(tiers.filter((_, j) => j !== i)); }}>
            <Trash2 size={20} color={colors.muted}/>
          </IconButton>
        </View>
      </View>)}
      {say(problems.list) ? <Txt size="small" color={colors.error}>{say(problems.list)}</Txt> : null}
      {tiers.length < 20 && <Button variant="quiet" small icon={<Plus size={16} color={colors.ink}/>} title={t('Add quantity price', 'परिमाण मूल्य थप्नुहोस्')} onPress={() => onTiers([...tiers, { min_quantity: '', unit_price: '' }])}/>}
    </>}
  </View>;
}
