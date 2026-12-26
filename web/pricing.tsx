import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { useApp } from './context';
import { npr, type Product } from './api';

/* Price rules a product can carry. The invoice form applies them as a suggestion; the
   person at the counter can still type any price on the line. */
export type Tier = { min_quantity: string; unit_price: string };
export type PriceRule = { method: 'area' | 'tiers'; area_unit?: 'sqft' | 'sqm'; tiers?: Tier[] } | null;
/* One size on a line priced by area. The server works out the same area and checks it. */
export type Size = {
  label?: string;
  width: string;
  height: string;
  dim: string;
  copies: string | number;
  discount?: string;
};
/* One kind of a product sold by the piece, at the line's rate: "Birthday card", 20 copies. */
export type Piece = { label: string; copies: string | number };

const AREA = {
  sqft: { label: 'sq ft', dims: { ft: 1, in: 1 / 12 } as Record<string, number> },
  sqm: { label: 'sq m', dims: { m: 1, cm: 0.01 } as Record<string, number> },
};
export const areaLabel = (rule: PriceRule) => AREA[rule?.area_unit || 'sqft'].label;
export const ruleOf = (product?: Product): PriceRule =>
  (product as (Product & { pricing?: PriceRule }) | undefined)?.pricing || null;
const trim = (n: number, places = 4) => String(Math.round(n * 10 ** places) / 10 ** places);

/* The highest tier the quantity reaches, or null below the first one. */
export function tierFor(rule: PriceRule, quantity: number) {
  if (rule?.method !== 'tiers') return null;
  let hit: Tier | null = null;
  for (const tier of [...(rule.tiers || [])].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity)))
    if (quantity >= Number(tier.min_quantity)) hit = tier;
  return hit;
}

/* Unit price a tiered product should carry at this quantity (pack lines priced per pack). */
export function tierPrice(product: Product | undefined, quantity: string, unit: 'base' | 'pack') {
  const rule = ruleOf(product);
  if (!product || rule?.method !== 'tiers') return null;
  const pack = unit === 'pack' ? Number(product.pack_size || 1) : 1;
  const tier = tierFor(rule, Number(quantity || 0) * pack);
  return trim(Number(tier ? tier.unit_price : product.sale_price || 0) * pack, 2);
}

/* Width x height x copies in the product's square unit, e.g. 10 x 4 ft x 2 = 80 sq ft. */
export function areaOf(rule: PriceRule, size: Size) {
  const w = Number(size.width),
    h = Number(size.height),
    copies = Number(size.copies || 1);
  if (!Number.isInteger(copies)) return null;
  if (!(w > 0 && h > 0 && copies > 0)) return null;
  const factor = AREA[rule?.area_unit || 'sqft'].dims[size.dim] ?? 1;
  const quantity = trim(w * factor * h * factor * copies, 2);
  const text = `${trim(w)} × ${trim(h)} ${size.dim}${copies !== 1 ? `, ${trim(copies)} copies` : ''}`;
  return Number(quantity) > 0 ? { quantity, text } : null;
}
export const blankSize = (rule: PriceRule, dim?: string): Size => ({
  width: '',
  height: '',
  dim: dim || (rule?.area_unit === 'sqm' ? 'm' : 'ft'),
  copies: '1',
  discount: '',
});

/* Only the sizes that are filled in, as the server takes them. */
export function completeSizes(rule: PriceRule, sizes: Size[] | undefined) {
  return (sizes || [])
    .filter(x => areaOf(rule, x))
    .map(x => ({
      label: (x.label || '').trim(),
      width: String(x.width),
      height: String(x.height),
      dim: x.dim,
      copies: Number(x.copies),
      discount: String(x.discount || '0'),
    }));
}

/* Lines for products priced by area take their quantity and discount from their sizes. */
export function sizedTotals(rule: PriceRule, sizes: Size[]) {
  let quantity = 0,
    discount = 0;
  for (const size of sizes) {
    const area = areaOf(rule, size);
    if (area) {
      quantity += Number(area.quantity);
      discount += Number(size.discount || 0);
    }
  }
  return { quantity: quantity ? trim(quantity, 2) : '', discount: trim(discount, 2) };
}

type LineState = {
  quantity: string;
  unit_price: string;
  discount?: string;
  discount_mode?: 'rs' | 'pct';
  unit: 'base' | 'pack';
  description?: string;
  sizes?: Size[];
  price_manual?: boolean;
};

/* The calculator shown under an invoice or quotation line for products with a price rule. */
export function LinePricing({
  product,
  item,
  index,
  onChange,
}: {
  product?: Product;
  item: LineState;
  index: number;
  onChange: (value: Partial<LineState>) => void;
}) {
  const { t } = useApp();
  const rule = ruleOf(product);
  if (!product || !rule) return null;
  if (rule.method === 'area') return <SizeRows rule={rule} item={item} index={index} onChange={onChange} />;
  const suggested = tierPrice(product, item.quantity, item.unit);
  const pack = item.unit === 'pack' ? Number(product.pack_size || 1) : 1;
  const active = tierFor(rule, Number(item.quantity || 0) * pack);
  const tiers = [...(rule.tiers || [])].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity));
  return (
    <div
      className="line-calc tiers"
      aria-label={t(`Quantity prices for ${product.name}`, `${product.name} को परिमाण अनुसार मूल्य`)}
    >
      <span className="calc-label">{t('Quantity prices', 'परिमाण अनुसार मूल्य')}</span>
      <ul>
        {tiers.map(tier => (
          <li key={tier.min_quantity} className={active === tier ? 'active' : ''}>
            {trim(Number(tier.min_quantity))}+ {product.unit}: <b>{npr(tier.unit_price)}</b>
          </li>
        ))}
      </ul>
      {item.price_manual && suggested && Number(suggested) !== Number(item.unit_price) && (
        <button
          type="button"
          className="text-button"
          onClick={() => onChange({ unit_price: suggested, price_manual: false })}
        >
          {t(`Use ${npr(suggested)} each`, `${npr(suggested)} प्रयोग गर्नुहोस्`)}
        </button>
      )}
    </div>
  );
}

/* Several sizes on one line: width × height × copies each, with its own discount. */
function SizeRows({
  rule,
  item,
  index,
  onChange,
}: {
  rule: PriceRule;
  item: LineState;
  index: number;
  onChange: (value: Partial<LineState>) => void;
}) {
  const { t } = useApp();
  const sizes = item.sizes?.length ? item.sizes : [blankSize(rule)];
  const unitLabel = areaLabel(rule);
  const dims = Object.keys(AREA[rule?.area_unit || 'sqft'].dims);
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(false);
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    // Straight to the first measurement: the name is optional.
    list.current?.lastElementChild?.querySelector<HTMLInputElement>('.field:not(.calc-name) input')?.focus();
  }, [sizes.length]);
  const save = (next: Size[]) => {
    const totals = sizedTotals(rule, next);
    onChange({ sizes: next, quantity: totals.quantity, discount: totals.discount, discount_mode: 'rs', unit: 'base' });
  };
  const update = (n: number, patch: Partial<Size>) => save(sizes.map((x, j) => (j === n ? { ...x, ...patch } : x)));
  const label = (name: string, n: number) => `${name} line ${index + 1} size ${n + 1}`;
  const price = Number(item.unit_price || 0);
  const total = sizedTotals(rule, sizes);
  return (
    <fieldset className="line-calc size-rows">
      <legend>{t(`Sizes (priced per ${unitLabel})`, `नापहरू (प्रति ${unitLabel})`)}</legend>
      <div className="size-list" ref={list}>
        {sizes.map((size, n) => {
          const area = areaOf(rule, size);
          const amount = area ? Number(area.quantity) * price - Number(size.discount || 0) : null;
          return (
            <div className="size-row" key={n}>
              <label className="field calc-name">
                <span>{t('Name (optional)', 'नाम (ऐच्छिक)')}</span>
                <input
                  aria-label={label('Name', n)}
                  maxLength={80}
                  placeholder={t('e.g. Front banner', 'जस्तै: अगाडिको ब्यानर')}
                  value={size.label || ''}
                  onChange={e => update(n, { label: e.target.value })}
                />
              </label>
              <label className="field">
                <span>{t('Width', 'चौडाइ')}</span>
                <input
                  aria-label={label('Width', n)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={size.width}
                  onChange={e => update(n, { width: e.target.value })}
                />
              </label>
              <span className="calc-x" aria-hidden="true">
                ×
              </span>
              <label className="field">
                <span>{t('Height', 'उचाइ')}</span>
                <input
                  aria-label={label('Height', n)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={size.height}
                  onChange={e => update(n, { height: e.target.value })}
                />
              </label>
              <label className="field calc-dim">
                <span>{t('In', 'एकाइ')}</span>
                <select
                  aria-label={label('Measured in', n)}
                  value={size.dim}
                  onChange={e => update(n, { dim: e.target.value })}
                >
                  {dims.map(d => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field calc-copies">
                <span>{t('Copies', 'प्रति')}</span>
                <input
                  aria-label={label('Copies', n)}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={size.copies}
                  onChange={e => update(n, { copies: e.target.value })}
                />
              </label>
              <label className="field calc-discount">
                <span>{t('Discount (Rs)', 'छुट (रु)')}</span>
                <input
                  aria-label={label('Discount', n)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={size.discount || ''}
                  onChange={e => update(n, { discount: e.target.value })}
                />
              </label>
              <output className="size-amount" aria-live="polite">
                {area ? (
                  <>
                    <b>
                      {area.quantity} {unitLabel}
                    </b>{' '}
                    = <b>{npr(amount!)}</b>
                  </>
                ) : (
                  t('Enter width and height', 'चौडाइ र उचाइ लेख्नुहोस्')
                )}
              </output>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove size ${n + 1} from line ${index + 1}`}
                disabled={sizes.length === 1}
                onClick={() => save(sizes.filter((_, j) => j !== n))}
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="size-footer">
        <button
          type="button"
          className="button quiet"
          aria-label={`Add size to line ${index + 1}`}
          onClick={() => {
            added.current = true;
            save([...sizes, blankSize(rule, sizes[sizes.length - 1]?.dim)]);
          }}
        >
          <Plus size={15} />
          {t('Add size', 'नाप थप्नुहोस्')}
        </button>
        <output className="calc-result" aria-live="polite">
          {total.quantity ? (
            <>
              {total.quantity} {unitLabel} × {npr(price)}
              {Number(total.discount) ? <> − {npr(total.discount)}</> : null} ={' '}
              <b>{npr(Number(total.quantity) * price - Number(total.discount))}</b>
            </>
          ) : (
            t('Add the sizes to work out the quantity.', 'परिमाण निकाल्न नापहरू लेख्नुहोस्।')
          )}
        </output>
      </div>
    </fieldset>
  );
}

/* Only the kinds that are filled in, as the server takes them. */
export const completePieces = (pieces: Piece[] | undefined) =>
  (pieces || [])
    .filter(x => x.label.trim() && Number.isInteger(Number(x.copies)) && Number(x.copies) > 0)
    .map(x => ({ label: x.label.trim(), copies: Number(x.copies) }));

/* Kinds of one product sold by the piece, each with its copies, all at the line's rate. The line's quantity is their total. */
export function PieceRows({
  item,
  index,
  unit,
  onChange,
}: {
  item: LineState & { pieces?: Piece[] };
  index: number;
  unit: string;
  onChange: (value: Partial<LineState & { pieces?: Piece[] }>) => void;
}) {
  const { t } = useApp();
  const pieces = item.pieces || [];
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(false);
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    list.current?.lastElementChild?.querySelector<HTMLInputElement>('input')?.focus();
  }, [pieces.length]);
  const save = (next: Piece[]) => {
    const total = next.reduce((sum, x) => sum + (Number.isInteger(Number(x.copies)) ? Number(x.copies) : 0), 0);
    // No kinds left: the line goes back to a plain quantity.
    onChange(
      next.length ? { pieces: next, quantity: total ? String(total) : '', unit: 'base' } : { pieces: undefined },
    );
  };
  const update = (n: number, patch: Partial<Piece>) => save(pieces.map((x, j) => (j === n ? { ...x, ...patch } : x)));
  const label = (name: string, n: number) => `${name} line ${index + 1} kind ${n + 1}`;
  const price = Number(item.unit_price || 0);
  const total = completePieces(pieces).reduce((sum, x) => sum + x.copies, 0);
  return (
    <fieldset className="line-calc size-rows piece-rows">
      <legend>{t(`Kinds, each at ${npr(price)} per ${unit}`, `प्रकारहरू, प्रति ${unit} ${npr(price)}`)}</legend>
      <div className="size-list" ref={list}>
        {pieces.map((piece, n) => {
          const copies = Number(piece.copies);
          const ok = Number.isInteger(copies) && copies > 0;
          return (
            <div className="size-row" key={n}>
              <label className="field calc-name">
                <span>{t('Kind', 'प्रकार')}</span>
                <input
                  aria-label={label('Kind', n)}
                  maxLength={80}
                  required
                  placeholder={t('e.g. Birthday card', 'जस्तै: जन्मदिन कार्ड')}
                  value={piece.label}
                  onChange={e => update(n, { label: e.target.value })}
                />
              </label>
              <label className="field calc-copies">
                <span>{t('Copies', 'प्रति')}</span>
                <input
                  aria-label={label('Copies', n)}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  required
                  value={piece.copies}
                  onChange={e => update(n, { copies: e.target.value })}
                />
              </label>
              <output className="size-amount" aria-live="polite">
                {ok ? (
                  <>
                    {copies} × {npr(price)} = <b>{npr(copies * price)}</b>
                  </>
                ) : (
                  t('Enter the copies', 'प्रति लेख्नुहोस्')
                )}
              </output>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove kind ${n + 1} from line ${index + 1}`}
                onClick={() => save(pieces.filter((_, j) => j !== n))}
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="size-footer">
        <button
          type="button"
          className="button quiet"
          aria-label={`Add kind to line ${index + 1}`}
          onClick={() => {
            added.current = true;
            save([...pieces, { label: '', copies: '1' }]);
          }}
        >
          <Plus size={15} />
          {t('Add kind', 'प्रकार थप्नुहोस्')}
        </button>
        <output className="calc-result" aria-live="polite">
          {total ? (
            <>
              {total} {unit} × {npr(price)} = <b>{npr(total * price)}</b>
            </>
          ) : (
            t('Name each kind and its copies.', 'हरेक प्रकार र प्रति लेख्नुहोस्।')
          )}
        </output>
      </div>
    </fieldset>
  );
}
