import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ScanBarcode } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, send } from '../../../lib/api';
import { refreshCompany, useApp, useData } from '../../../lib/session';
import { Button, Card, Empty, ErrorNotice, Field, Header, Notice, QueryView, Screen, SectionTitle, Select, Skeleton, SwitchRow, Txt, errorMessage } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { canEditProducts, type EditableProduct } from '../../../features/stock/model';
import { buildRule, moneyProblem, quantityProblem, ruleOf, tierProblems, type Method, type Tier } from '../../../features/stock/pricing';
import { PriceRuleEditor } from '../../../features/stock/PriceRuleEditor';
import { ScanSheet } from '../../../features/bills/ScanSheet';

const NEW_CATEGORY = '__new';

export default function ProductEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t, me } = useApp();
  const products = useData<EditableProduct[]>('/products');
  const editing = !!id;
  const title = editing ? t('Edit product', 'वस्तु सम्पादन') : t('Add product', 'वस्तु थप्नुहोस्');
  if (!canEditProducts(me)) return <>
    <Header title={title}/>
    <Screen><Notice>{t('Only the owner, accountant or warehouse staff can add or change products.', 'मालिक, लेखापाल वा गोदामका कर्मचारीले मात्र वस्तु थप्न वा बदल्न सक्छन्।')}</Notice></Screen>
  </>;
  if (!editing) return <ProductForm all={products.data ?? []}/>;
  return <QueryView query={products} loading={<><Header title={title}/><Screen><Skeleton/></Screen></>}>{list => {
    const product = list.find(p => p.id === id);
    return product
      ? <ProductForm key={product.id} product={product} all={list}/>
      : <><Header title={title}/><Screen><Empty title={t('This product is not in your list', 'यो वस्तु सूचीमा छैन')} action={<Button variant="quiet" title={t('Open Stock', 'मौज्दात खोल्नुहोस्')} onPress={() => router.replace('/stock')}/>}/></Screen></>;
  }}</QueryView>;
}

function ProductForm({ product, all }: { product?: EditableProduct; all: EditableProduct[] }) {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const editing = !!product;
  const units = me.company.units;
  const rule = ruleOf(product);

  const [name, setName] = useState(product?.name ?? '');
  const [service, setService] = useState(product?.track_stock === false);
  const [method, setMethod] = useState<Method>(rule?.method ?? 'fixed');
  const [areaUnit, setAreaUnit] = useState<'sqft' | 'sqm'>(rule?.area_unit ?? 'sqft');
  const [tiers, setTiers] = useState<Tier[]>(rule?.tiers?.length ? rule.tiers.map(x => ({ min_quantity: String(x.min_quantity), unit_price: String(x.unit_price) })) : [{ min_quantity: '', unit_price: '' }]);
  const [unit, setUnit] = useState(product?.unit ?? '');
  const [packUnit, setPackUnit] = useState(product?.pack_unit || (units.includes('carton') ? 'carton' : units.includes('pack') ? 'pack' : me.company.default_unit));
  const [packSize, setPackSize] = useState(product ? String(product.pack_size) : '1');
  const [salePrice, setSalePrice] = useState(product ? String(product.sale_price) : '');
  const [reorder, setReorder] = useState(product ? String(product.reorder_level) : '0');
  const [category, setCategory] = useState(product?.category || 'General');
  const [newCategory, setNewCategory] = useState('');
  // A new product's SKU follows the category until the person types their own.
  const [sku, setSku] = useState(product?.sku ?? '');
  const [ownSku, setOwnSku] = useState(editing);
  const [scanning, setScanning] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const chosenCategory = category === NEW_CATEGORY ? newCategory.trim() : category;
  const categories = useMemo(() => [...new Set(['General', ...all.map(p => p.category || 'General'), ...(product?.category ? [product.category] : [])])].sort((a, b) => a.localeCompare(b)), [all, product]);
  const suggested = useData<{ sku: string }>(`/products/next-sku?category=${encodeURIComponent(chosenCategory || 'General')}`, !ownSku);
  const shownSku = ownSku ? sku : suggested.data?.sku ?? '';
  const shownUnit = unit || (method === 'area' ? (areaUnit === 'sqm' ? 'sq m' : 'sq ft') : service && units.includes('job') ? 'job' : me.company.default_unit);
  // Each list keeps the product's current value even if it was spelled outside the company's units.
  const unitChoices = (current?: string) => (current && !units.includes(current) ? [current, ...units] : units).map(u => ({ value: u, label: u }));

  // The same limits as api/schemas.py ProductIn.
  const problems = {
    name: name.trim().length < 2 ? t('Enter a name of at least 2 characters.', 'कम्तीमा २ अक्षरको नाम लेख्नुहोस्।') : name.trim().length > 180 ? t('Keep the name to 180 characters.', 'नाम १८० अक्षरभित्र राख्नुहोस्।') : undefined,
    category: category === NEW_CATEGORY && !newCategory.trim() ? t('Enter the new category name.', 'नयाँ समूहको नाम लेख्नुहोस्।') : chosenCategory.length > 80 ? t('Keep the category to 80 characters.', 'समूह ८० अक्षरभित्र राख्नुहोस्।') : undefined,
    sku: shownSku.length > 60 ? t('Keep the SKU to 60 characters.', 'SKU ६० अक्षरभित्र राख्नुहोस्।') : undefined,
    salePrice: pair(moneyProblem(salePrice)),
    packSize: service ? undefined : pair(quantityProblem(packSize)),
    reorder: service ? undefined : pair(quantityProblem(reorder, true)),
  };
  function pair(p: [string, string] | null) { return p ? t(p[0], p[1]) : undefined; }
  const tierCheck = tierProblems(tiers);
  const tiersBad = method === 'tiers' && (!!tierCheck.list || Object.keys(tierCheck.rows).length > 0);
  const invalid = Object.values(problems).some(Boolean) || tiersBad;
  const show = (p?: string) => tried ? p : undefined;

  const wasTracked = editing && product?.track_stock !== false;
  const stockRefusal = error instanceof ApiError && error.status === 422 && wasTracked && service && /stock/i.test(error.message);

  async function save() {
    setTried(true);
    if (invalid || busy) return;
    setBusy(true); setError(null);
    const body = {
      name: name.trim(), sku: shownSku.trim(), category: chosenCategory || 'General', unit: shownUnit,
      sale_price: salePrice.trim() || '0', track_stock: !service, pricing: buildRule(method, areaUnit, tiers),
      // Services keep no stock: no pack and no reorder level, as on the website.
      ...(service ? { reorder_level: '0' } : { pack_unit: packUnit, pack_size: packSize.trim(), reorder_level: reorder.trim() || '0' }),
    };
    try {
      const saved = editing ? await send<{ id: string }>(`/products/${product!.id}`, body, undefined, 'PUT') : await send<{ id: string }>('/products', body);
      await refreshCompany(cache, me.tenant_id);
      if (editing) router.back(); else router.replace(`/products/${saved.id}`);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  const priceLabel = method === 'area'
    ? t(`Rate per ${areaUnit === 'sqm' ? 'sq m' : 'sq ft'} (Rs.)`, `प्रति ${areaUnit === 'sqm' ? 'वर्ग मि.' : 'वर्ग फु.'} दर (रु.)`)
    : method === 'tiers' ? t('Price each, below the first quantity (Rs.)', 'पहिलो परिमाणभन्दा कममा प्रति एकाइ मूल्य (रु.)')
    : service ? t('Usual price (Rs.)', 'सामान्य मूल्य (रु.)') : t('Sale price (Rs.)', 'बिक्री मूल्य (रु.)');

  return <>
    <Header title={editing ? t('Edit product', 'वस्तु सम्पादन') : t('Add product', 'वस्तु थप्नुहोस्')} subtitle={product?.name}/>
    <Screen keyboard footer={<View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
      {error && !stockRefusal ? <ErrorNotice error={error}/> : null}
      {tried && invalid ? <Txt size="small" color={colors.error}>{t('Check the fields marked in red.', 'रातोमा देखाइएका ठाउँ जाँच्नुहोस्।')}</Txt> : null}
      <Button title={editing ? t('Save changes', 'परिवर्तन राख्नुहोस्') : t('Save product', 'वस्तु राख्नुहोस्')} busy={busy} onPress={save}/>
    </View>}>
      <Card>
        <Field label={t('Product name', 'वस्तुको नाम')} value={name} onChangeText={setName} maxLength={180} autoFocus={!editing} error={show(problems.name)}/>
        <SwitchRow label={t('Service or made-to-order', 'सेवा वा अर्डर अनुसार')} value={service} onChange={v => { setService(v); setError(null); }}
          hint={t('No stock is kept and the price can change on every invoice, e.g. printing jobs, design, delivery.', 'मौज्दात राखिँदैन र हरेक बीजकमा मूल्य फरक हुन सक्छ।')}/>
        {stockRefusal ? <Notice tone="error">{errorMessage(error)}</Notice> : null}
      </Card>

      <Card>
        <Select label={t('Category', 'समूह')} value={category} onChange={setCategory} searchable={categories.length > 8}
          options={[...categories.map(c => ({ value: c, label: c })), { value: NEW_CATEGORY, label: t('New category…', 'नयाँ समूह…') }]}/>
        {category === NEW_CATEGORY && <Field label={t('New category name', 'नयाँ समूहको नाम')} value={newCategory} onChangeText={setNewCategory} maxLength={80} autoFocus error={show(problems.category)}/>}
        <ScanSheet visible={scanning} onClose={() => setScanning(false)} onCode={code => { setScanning(false); setOwnSku(true); setSku(code); }}/>
        <Field label="SKU" value={shownSku}
          right={<Pressable accessibilityRole="button" accessibilityLabel={t('Scan the barcode into the SKU', 'बारकोड स्क्यान गरेर SKU भर्नुहोस्')} hitSlop={8} onPress={() => setScanning(true)}><ScanBarcode size={20} color={colors.link}/></Pressable>} maxLength={60} autoCapitalize="characters" autoCorrect={false} error={show(problems.sku)}
          onChangeText={v => { setOwnSku(true); setSku(v); }}
          placeholder={!ownSku && suggested.isLoading ? t('Working out the next code…', 'अर्को कोड निकाल्दै…') : undefined}
          hint={editing ? t('A short unique code used to search. Scan the pack’s barcode here to find it by scanning on bills.', 'खोज्न प्रयोग हुने छोटो कोड। बिलमा स्क्यान गरेर भेट्न प्याकेटको बारकोड यहाँ स्क्यान गर्नुहोस्।') : t('Filled in from the category. Type over it to use your own code.', 'समूहबाट आफैं भरिन्छ। आफ्नै कोड चाहिए बदल्नुहोस्।')}/>
        <Select label={t('Base unit', 'आधार एकाइ')} value={shownUnit} onChange={setUnit} options={unitChoices(shownUnit)} searchable={units.length > 8}
          hint={t('Units come from Settings > Units.', 'एकाइहरू सेटिङ > एकाइबाट आउँछन्।')}/>
      </Card>

      <Card>
        <Field label={priceLabel} value={salePrice} onChangeText={setSalePrice} keyboardType="decimal-pad" placeholder="0" error={show(problems.salePrice)}
          hint={service && method === 'fixed' ? t('Filled in on invoices; change it there for each job.', 'बीजकमा आफैं भरिन्छ; हरेक कामका लागि बदल्न सकिन्छ।') : undefined}/>
        {!service && <>
          <Select label={t('Pack unit', 'प्याक एकाइ')} value={packUnit} onChange={setPackUnit} options={unitChoices(packUnit)} searchable={units.length > 8}/>
          <Field label={t(`${shownUnit} in one ${packUnit}`, `एक ${packUnit} मा ${shownUnit}`)} value={packSize} onChangeText={setPackSize} keyboardType="decimal-pad" error={show(problems.packSize)}
            hint={t('Lets you buy or sell by the pack. Use 1 if you never do.', 'प्याकमा किनबेच गर्न। नगर्ने भए १ राख्नुहोस्।')}/>
          <Field label={t('Reorder level', 'न्यूनतम मौज्दात')} value={reorder} onChangeText={setReorder} keyboardType="decimal-pad" error={show(problems.reorder)}
            hint={t('You are alerted when stock falls to this level.', 'मौज्दात यति पुग्दा सूचना आउँछ।')}/>
        </>}
      </Card>

      <SectionTitle title={t('Price rule', 'मूल्य नियम')}/>
      <Card>
        <PriceRuleEditor method={method} areaUnit={areaUnit} tiers={tiers} onTiers={setTiers} unit={shownUnit} problems={tierCheck} showProblems={tried}
          onMethod={m => { setMethod(m); if (m === 'area' && !unit) setUnit(areaUnit === 'sqm' ? 'sq m' : 'sq ft'); }}
          onAreaUnit={next => { setAreaUnit(next); if (['sq ft', 'sq m', ''].includes(unit)) setUnit(next === 'sqm' ? 'sq m' : 'sq ft'); }}/>
      </Card>
    </Screen>
  </>;
}
