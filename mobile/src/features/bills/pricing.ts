import type { Product } from '../../lib/api';

/* A copy of the pure helpers in web/pricing.tsx (that file also holds web-only React), so a quantity or
   area price on the phone comes out exactly as on the website and the server. */
export type Tier = { min_quantity: string; unit_price: string };
export type PriceRule = { method: 'area' | 'tiers'; area_unit?: 'sqft' | 'sqm'; tiers?: Tier[] } | null;
export type Size = { width: string; height: string; dim: string; copies: string | number; discount?: string };

export const AREA = {
  sqft: { label: 'sq ft', dims: { ft: 1, in: 1 / 12 } as Record<string, number> },
  sqm: { label: 'sq m', dims: { m: 1, cm: 0.01 } as Record<string, number> },
};
export const areaLabel = (rule: PriceRule) => AREA[rule?.area_unit || 'sqft'].label;
export const ruleOf = (product?: Product): PriceRule => (product as (Product & { pricing?: PriceRule }) | undefined)?.pricing || null;
export const trim = (n: number, places = 4) => String(Math.round(n * 10 ** places) / 10 ** places);

export function tierFor(rule: PriceRule, quantity: number) {
  if (rule?.method !== 'tiers') return null;
  let hit: Tier | null = null;
  for (const tier of [...(rule.tiers || [])].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity))) if (quantity >= Number(tier.min_quantity)) hit = tier;
  return hit;
}

export function tierPrice(product: Product | undefined, quantity: string, unit: 'base' | 'pack') {
  const rule = ruleOf(product);
  if (!product || rule?.method !== 'tiers') return null;
  const pack = unit === 'pack' ? Number(product.pack_size || 1) : 1;
  const tier = tierFor(rule, Number(quantity || 0) * pack);
  return trim(Number(tier ? tier.unit_price : product.sale_price || 0) * pack, 2);
}

export function areaOf(rule: PriceRule, size: Size) {
  const w = Number(size.width), h = Number(size.height), copies = Number(size.copies || 1);
  if (!Number.isInteger(copies)) return null;
  if (!(w > 0 && h > 0 && copies > 0)) return null;
  const factor = AREA[rule?.area_unit || 'sqft'].dims[size.dim] ?? 1;
  const quantity = trim(w * factor * h * factor * copies, 2);
  const text = `${trim(w)} × ${trim(h)} ${size.dim}${copies !== 1 ? `, ${trim(copies)} copies` : ''}`;
  return Number(quantity) > 0 ? { quantity, text } : null;
}

export const blankSize = (rule: PriceRule, dim?: string): Size => ({ width: '', height: '', dim: dim || (rule?.area_unit === 'sqm' ? 'm' : 'ft'), copies: '1', discount: '' });

export function completeSizes(rule: PriceRule, sizes: Size[] | undefined) {
  return (sizes || []).filter(x => areaOf(rule, x)).map(x => ({ width: String(x.width), height: String(x.height), dim: x.dim, copies: Number(x.copies), discount: String(x.discount || '0') }));
}

export function sizedTotals(rule: PriceRule, sizes: Size[]) {
  let quantity = 0, discount = 0;
  for (const size of sizes) { const area = areaOf(rule, size); if (area) { quantity += Number(area.quantity); discount += Number(size.discount || 0); } }
  return { quantity: quantity ? trim(quantity, 2) : '', discount: trim(discount, 2) };
}
