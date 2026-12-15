import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { ruleOf, type PriceRule, type Tier } from '../pricing';
import { api, send, type Product } from '../api';
import { useApp, useData, refreshCompany } from '../context';
import { Button, ErrorNotice, Field, Modal, Select } from '../components';

export type EditableProduct = Product & { track_stock?: boolean };
export function ProductForm({ onClose, product }: { onClose: () => void; product?: EditableProduct }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const editing = !!product;
  const [service, setService] = useState(product?.track_stock === false);
  const rule = ruleOf(product);
  const [method, setMethod] = useState<'fixed' | 'area' | 'tiers'>(rule?.method || 'fixed');
  const [areaUnit, setAreaUnit] = useState<'sqft' | 'sqm'>(rule?.area_unit || 'sqft');
  const [tiers, setTiers] = useState<Tier[]>(rule?.tiers?.length ? rule.tiers : [{ min_quantity: '', unit_price: '' }]);
  const [unit, setUnit] = useState(product?.unit || '');
  const units = me.company.units;
  const shownUnit =
    unit ||
    (method === 'area'
      ? areaUnit === 'sqm'
        ? 'sq m'
        : 'sq ft'
      : service && units.includes('job')
        ? 'job'
        : me.company.default_unit);
  // Each list keeps the product's current value even if it was spelled outside the company's units.
  const unitChoices = (current?: string) => (current && !units.includes(current) ? [current, ...units] : units);
  const all = useData<Product[]>('/products');
  const categories = [
    ...new Set([
      'General',
      ...(all.data || []).map(p => p.category || 'General'),
      ...(product?.category ? [product.category] : []),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const [category, setCategory] = useState(product?.category || 'General');
  const [newCategory, setNewCategory] = useState('');
  const chosenCategory = category === '__new' ? newCategory.trim() : category;
  // A new product's SKU follows the category until the user types their own.
  const [sku, setSku] = useState(product?.sku || '');
  const [ownSku, setOwnSku] = useState(editing);
  const suggested = useQuery({
    queryKey: [me.tenant_id, '/products/next-sku', chosenCategory],
    queryFn: () =>
      api<{ sku: string }>(`/products/next-sku?category=${encodeURIComponent(chosenCategory || 'General')}`),
    enabled: !ownSku,
  });
  const shownSku = ownSku ? sku : (suggested.data?.sku ?? '');
  const pricing = (): PriceRule =>
    method === 'fixed'
      ? null
      : method === 'area'
        ? { method, area_unit: areaUnit }
        : { method, tiers: tiers.filter(x => x.min_quantity && x.unit_price) };
  const mutation = useMutation({
    mutationFn: (value: unknown) =>
      editing
        ? api(`/products/${product!.id}`, { method: 'PUT', body: JSON.stringify(value) })
        : send('/products', value),
    onSuccess: () => {
      refreshCompany(cache, me.tenant_id);
      onClose();
    },
  });
  return (
    <Modal title={editing ? t('Edit product', 'वस्तु सम्पादन') : t('Add product', 'वस्तु थप्नुहोस्')} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, unknown>;
          mutation.mutate({
            ...data,
            category: chosenCategory,
            sku: shownSku,
            track_stock: !service,
            pricing: pricing(),
            ...(service ? { reorder_level: '0' } : {}),
          });
        }}
      >
        <Field
          label={t('Product name', 'वस्तुको नाम')}
          name="name"
          required
          minLength={2}
          maxLength={180}
          autoFocus
          defaultValue={product?.name}
        />
        <label className="check-row">
          <input type="checkbox" checked={service} onChange={e => setService(e.target.checked)} />
          <span>
            <strong>{t('Service or made-to-order', 'सेवा वा अर्डर अनुसार')}</strong>{' '}
            {t(
              'No stock is kept and the price can change on every invoice, e.g. printing jobs, design, delivery.',
              'मौज्दात राखिँदैन र हरेक बीजकमा मूल्य फरक हुन सक्छ।',
            )}
          </span>
        </label>
        <div className="form-grid">
          <Select label={t('Category', 'समूह')} value={category} onChange={e => setCategory(e.target.value)}>
            {categories.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="__new">{t('New category…', 'नयाँ समूह…')}</option>
          </Select>
          {category === '__new' && (
            <Field
              label={t('New category name', 'नयाँ समूहको नाम')}
              value={newCategory}
              onChange={e => setNewCategory(e.target.value)}
              required
              minLength={1}
              maxLength={80}
              autoFocus
            />
          )}
          <Field
            label="SKU"
            value={shownSku}
            maxLength={60}
            onChange={e => {
              setOwnSku(true);
              setSku(e.target.value);
            }}
            placeholder={
              !ownSku && suggested.isLoading ? t('Working out the next code…', 'अर्को कोड निकाल्दै…') : undefined
            }
            hint={
              editing
                ? t('A short unique code used to search.', 'खोज्न प्रयोग हुने छोटो कोड।')
                : t(
                    'Filled in from the category. Type over it to use your own code.',
                    'समूहबाट आफैं भरिन्छ। आफ्नै कोड चाहिए बदल्नुहोस्।',
                  )
            }
          />
          <Select
            label={t('Base unit', 'आधार एकाइ')}
            name="unit"
            value={shownUnit}
            onChange={e => setUnit(e.target.value)}
          >
            {unitChoices(shownUnit).map(u => (
              <option key={u}>{u}</option>
            ))}
          </Select>
          <Field
            label={
              method === 'area'
                ? t(
                    `Rate per ${areaUnit === 'sqm' ? 'sq m' : 'sq ft'} (NPR)`,
                    `प्रति ${areaUnit === 'sqm' ? 'वर्ग मि.' : 'वर्ग फु.'} दर (रु.)`,
                  )
                : method === 'tiers'
                  ? t('Price each, below the first quantity (NPR)', 'पहिलो परिमाणभन्दा कममा प्रति एकाइ मूल्य (रु.)')
                  : service
                    ? t('Usual price (NPR)', 'सामान्य मूल्य (रु.)')
                    : t('Sale price (NPR)', 'बिक्री मूल्य (रु.)')
            }
            name="sale_price"
            type="number"
            min="0"
            step="any"
            defaultValue={product?.sale_price ?? '0'}
            required
            hint={
              service && method === 'fixed'
                ? t(
                    'Filled in on invoices; change it there for each job.',
                    'बीजकमा आफैं भरिन्छ; हरेक कामका लागि बदल्न सकिन्छ।',
                  )
                : undefined
            }
          />
          {!service && (
            <>
              <Select
                label={t('Pack unit', 'प्याक एकाइ')}
                name="pack_unit"
                defaultValue={
                  product?.pack_unit ||
                  (units.includes('carton') ? 'carton' : units.includes('pack') ? 'pack' : me.company.default_unit)
                }
              >
                {unitChoices(product?.pack_unit).map(u => (
                  <option key={u}>{u}</option>
                ))}
              </Select>
              <Field
                label={t('Base units per pack', 'एक प्याकमा आधार एकाइ')}
                name="pack_size"
                type="number"
                min="0.0001"
                step="any"
                defaultValue={product?.pack_size ?? '1'}
                required
              />
              <Field
                label={t('Reorder level', 'न्यूनतम मौज्दात')}
                name="reorder_level"
                type="number"
                min="0"
                step="any"
                defaultValue={product?.reorder_level ?? '0'}
                required
                hint={t('You are alerted when stock falls to this level.', 'मौज्दात यति पुग्दा सूचना आउँछ।')}
              />
            </>
          )}
        </div>
        <fieldset className="price-rule">
          <legend>{t('How is it priced on invoices?', 'बीजकमा मूल्य कसरी लाग्छ?')}</legend>
          <div className="segmented" role="group" aria-label={t('Pricing method', 'मूल्य तरिका')}>
            {(
              [
                ['fixed', 'One price', 'एउटै मूल्य'],
                ['area', 'By size', 'नाप अनुसार'],
                ['tiers', 'By quantity', 'परिमाण अनुसार'],
              ] as const
            ).map(([value, en, ne]) => (
              <button
                key={value}
                type="button"
                aria-pressed={method === value}
                onClick={() => {
                  setMethod(value);
                  if (value === 'area' && !unit) setUnit(areaUnit === 'sqm' ? 'sq m' : 'sq ft');
                }}
              >
                {t(en, ne)}
              </button>
            ))}
          </div>
          {method === 'fixed' && (
            <p className="muted">
              {t('The sale price is filled in on each invoice line.', 'हरेक बीजक लाइनमा बिक्री मूल्य आफैं भरिन्छ।')}
            </p>
          )}
          {method === 'area' && (
            <>
              <p className="muted">
                {t(
                  'For flex, banners, vinyl and boards. On the invoice you type width and height; the quantity is worked out and charged at the rate above.',
                  'फ्लेक्स, ब्यानर, भिनाइल र बोर्डका लागि। बीजकमा चौडाइ र उचाइ लेख्दा परिमाण आफैं निस्कन्छ।',
                )}
              </p>
              <Select
                label={t('Charged per', 'दर')}
                value={areaUnit}
                onChange={e => {
                  const next = e.target.value as 'sqft' | 'sqm';
                  setAreaUnit(next);
                  if (['sq ft', 'sq m', ''].includes(unit)) setUnit(next === 'sqm' ? 'sq m' : 'sq ft');
                }}
              >
                <option value="sqft">
                  {t('Square foot (width and height in ft or inches)', 'वर्ग फुट (फुट वा इन्च)')}
                </option>
                <option value="sqm">{t('Square metre (width and height in m or cm)', 'वर्ग मिटर (मिटर वा सेमी)')}</option>
              </Select>
            </>
          )}
          {method === 'tiers' && (
            <>
              <p className="muted">
                {t(
                  'For cards, flyers and other runs that get cheaper in bulk. The invoice picks the price for the quantity entered.',
                  'कार्ड, पर्चा जस्ता थोकमा सस्तो हुने कामका लागि। बीजकले परिमाण अनुसार मूल्य छान्छ।',
                )}
              </p>
              <div className="tier-rows">
                {tiers.map((tier, i) => (
                  <div className="tier-row" key={i}>
                    <Field
                      label={`${t('From quantity', 'परिमाणदेखि')} (${shownUnit}) ${i + 1}`}
                      type="number"
                      min="0.0001"
                      step="any"
                      required
                      value={tier.min_quantity}
                      onChange={e =>
                        setTiers(tiers.map((x, j) => (j === i ? { ...x, min_quantity: e.target.value } : x)))
                      }
                    />
                    <Field
                      label={`${t('Price each (NPR)', 'प्रति एकाइ (रु.)')} ${i + 1}`}
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={tier.unit_price}
                      onChange={e =>
                        setTiers(tiers.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${t('Remove quantity price', 'परिमाण मूल्य हटाउनुहोस्')} ${i + 1}`}
                      disabled={tiers.length === 1}
                      onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="button quiet"
                onClick={() => setTiers([...tiers, { min_quantity: '', unit_price: '' }])}
              >
                <Plus size={15} />
                {t('Add quantity price', 'परिमाण मूल्य थप्नुहोस्')}
              </button>
            </>
          )}
        </fieldset>
        <ErrorNotice error={mutation.error} />
        <div className="form-actions">
          <button className="button quiet" type="button" onClick={onClose}>
            {t('Cancel', 'रद्द')}
          </button>
          <Button type="submit" busy={mutation.isPending}>
            {editing ? t('Save changes', 'परिवर्तन राख्नुहोस्') : t('Save product', 'वस्तु राख्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
