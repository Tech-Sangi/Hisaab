import type { Product } from '../../lib/api';

/* Pure price-rule helpers copied from web/pricing.tsx (that file also holds web-only React), plus the checks
   api/schemas.py Pricing makes, so the product form refuses the same rules the server would. */
export type Tier = { min_quantity: string; unit_price: string };
export type PriceRule = { method: 'area' | 'tiers'; area_unit?: 'sqft' | 'sqm'; tiers?: Tier[] } | null;
export type Method = 'fixed' | 'area' | 'tiers';

export const AREA = {
  sqft: { label: 'sq ft', dims: { ft: 1, in: 1 / 12 } as Record<string, number> },
  sqm: { label: 'sq m', dims: { m: 1, cm: 0.01 } as Record<string, number> },
};
export const areaLabel = (rule: PriceRule) => AREA[rule?.area_unit || 'sqft'].label;
export const ruleOf = (product?: Product): PriceRule => (product as (Product & { pricing?: PriceRule }) | undefined)?.pricing || null;
export const trim = (n: number, places = 4) => String(Math.round(n * 10 ** places) / 10 ** places);

/* The tiers sorted by starting quantity, as the server stores them. */
export const sortedTiers = (rule: PriceRule) => [...(rule?.tiers || [])].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity));

/* The highest tier the quantity reaches, or null below the first one. */
export function tierFor(rule: PriceRule, quantity: number) {
  if (rule?.method !== 'tiers') return null;
  let hit: Tier | null = null;
  for (const tier of sortedTiers(rule)) if (quantity >= Number(tier.min_quantity)) hit = tier;
  return hit;
}

/* The rule the product form sends: null for one fixed price. Blank tier rows are dropped, as on the website. */
export function buildRule(method: Method, areaUnit: 'sqft' | 'sqm', tiers: Tier[]): PriceRule {
  if (method === 'fixed') return null;
  if (method === 'area') return { method, area_unit: areaUnit };
  return { method, tiers: tiers.filter(x => x.min_quantity.trim() && x.unit_price.trim()).map(x => ({ min_quantity: x.min_quantity.trim(), unit_price: x.unit_price.trim() })) };
}

const decimals = (value: string) => (value.split('.')[1] ?? '').length;

/* Number checks matching api/schemas.py: Money (>= 0, 2 places), Quantity (> 0, 4 places). Returns an English/Nepali pair or null. */
export function moneyProblem(value: string): [string, string] | null {
  const v = value.trim();
  if (!v) return ['Enter an amount, or 0.', 'रकम लेख्नुहोस्, वा ०।'];
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return ['Enter a number of 0 or more.', '० वा बढी सङ्ख्या लेख्नुहोस्।'];
  if (n > 99999999999) return ['That amount is too large.', 'रकम धेरै ठूलो भयो।'];
  if (decimals(v) > 2) return ['Use at most 2 decimal places.', 'दशमलवपछि बढीमा २ अङ्क।'];
  return null;
}

export function quantityProblem(value: string, allowZero = false): [string, string] | null {
  const v = value.trim();
  if (!v) return ['Enter a quantity.', 'परिमाण लेख्नुहोस्।'];
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) return allowZero ? ['Enter 0 or more.', '० वा बढी लेख्नुहोस्।'] : ['Enter a quantity above 0.', '० भन्दा बढी परिमाण लेख्नुहोस्।'];
  if (n > 999999999) return ['That quantity is too large.', 'परिमाण धेरै ठूलो भयो।'];
  if (decimals(v) > 4) return ['Use at most 4 decimal places.', 'दशमलवपछि बढीमा ४ अङ्क।'];
  return null;
}

/* Problems with quantity price rows, by row index, plus one for the whole list. Mirrors the server's Pricing check. */
export function tierProblems(tiers: Tier[]) {
  const rows: Record<number, { min?: [string, string]; price?: [string, string] }> = {};
  const filled = tiers.map((x, i) => [x, i] as const).filter(([x]) => x.min_quantity.trim() || x.unit_price.trim());
  for (const [x, i] of filled) {
    const min = quantityProblem(x.min_quantity);
    const price = moneyProblem(x.unit_price);
    if (min || price) rows[i] = { ...(min ? { min } : {}), ...(price ? { price } : {}) };
  }
  let list: [string, string] | null = null;
  if (!filled.length) list = ['Add at least one quantity price.', 'कम्तीमा एउटा परिमाण मूल्य थप्नुहोस्।'];
  else if (filled.length > 20) list = ['Keep it to 20 quantity prices or fewer.', 'बढीमा २० परिमाण मूल्य राख्नुहोस्।'];
  else {
    const seen = new Set<number>();
    for (const [x, i] of filled) {
      const q = Number(x.min_quantity);
      if (seen.has(q)) { rows[i] = { ...rows[i], min: ['Each quantity price needs a different starting quantity.', 'हरेक परिमाण मूल्यको सुरु परिमाण फरक हुनुपर्छ।'] }; }
      seen.add(q);
    }
  }
  return { rows, list };
}

/* A short line describing how a product is priced, for the detail screen. */
export function ruleSummary(rule: PriceRule, unit: string, t: (en: string, ne?: string) => string, money: (v: string) => string) {
  if (!rule) return null;
  if (rule.method === 'area') return rule.area_unit === 'sqm'
    ? t('By size: width × height, charged per sq m', 'नाप अनुसार: चौडाइ × उचाइ, प्रति वर्ग मि.')
    : t('By size: width × height, charged per sq ft', 'नाप अनुसार: चौडाइ × उचाइ, प्रति वर्ग फु.');
  return sortedTiers(rule).map(x => `${trim(Number(x.min_quantity))}+ ${unit}: ${money(x.unit_price)}`).join('\n');
}
