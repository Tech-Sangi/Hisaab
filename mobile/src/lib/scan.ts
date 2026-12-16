/* A scanned barcode picks the product whose code (SKU) is exactly that barcode, ignoring case, spaces and
   the leading zero a UPC-A gains when read as EAN-13. */
const clean = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function matchCode<T extends { sku?: string | null }>(products: T[], code: string): T | undefined {
  const c = clean(code);
  if (!c) return undefined;
  const variants = new Set([c, c.length === 13 && c.startsWith('0') ? c.slice(1) : c, c.length === 12 ? '0' + c : c]);
  return products.find(p => p.sku && variants.has(clean(p.sku)));
}
