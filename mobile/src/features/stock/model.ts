import type { Me, Product, Stock } from '../../lib/api';
import type { PriceRule } from './pricing';

/* A product as GET /products returns it: every ProductIn field. */
export type EditableProduct = Product & { track_stock?: boolean; pricing?: PriceRule };
export type Movement = { id: string; document_id: string; product_id: string; warehouse_id: string; date: string; quantity: string; value?: string };

/* Owner, Accountant and Warehouse may add and change products (api/main.py: FINANCE | {"Warehouse"}). */
export const canEditProducts = (me: Me) => ['Owner', 'Accountant', 'Warehouse'].includes(me.role);
/* Only Owner and Accountant may add warehouses (api/main.py: FINANCE). */
export const canAddWarehouse = (me: Me) => ['Owner', 'Accountant'].includes(me.role);

export const isService = (p?: EditableProduct) => p?.track_stock === false;

/* One product with its stock in each warehouse shown. */
export type StockGroup = {
  id: string; name: string; sku: string; category: string; unit: string; reorder: number; quantity: number;
  low: boolean; out: boolean; service: boolean; value: number | null; places: Stock[]; product?: EditableProduct;
};

/* Groups stock rows by product and adds products with no stock yet, like the website's inventory table. */
export function groupStock(stock: Stock[], products: EditableProduct[]): StockGroup[] {
  const byProduct = new Map<string, Stock[]>();
  for (const row of stock) byProduct.set(row.product_id, [...(byProduct.get(row.product_id) ?? []), row]);
  const ids = new Set([...products.map(p => p.id), ...byProduct.keys()]);
  const out: StockGroup[] = [];
  for (const id of ids) {
    const product = products.find(p => p.id === id);
    const places = (byProduct.get(id) ?? []).slice().sort((a, b) => a.warehouse.localeCompare(b.warehouse));
    const first = places[0];
    const service = isService(product);
    const reorder = Number(product?.reorder_level ?? first?.reorder_level ?? 0);
    const quantity = places.reduce((s, x) => s + Number(x.quantity), 0);
    const hasValue = places.some(x => x.value !== undefined);
    out.push({
      id, product, places, service, reorder, quantity,
      name: product?.name ?? first?.name ?? '', sku: product?.sku ?? first?.sku ?? '',
      category: product?.category || first?.category || 'General', unit: product?.unit || first?.unit || '',
      low: !service && (places.some(x => x.low_stock) || (reorder > 0 && quantity <= reorder)),
      out: !service && quantity <= 0,
      value: hasValue ? places.reduce((s, x) => s + Number(x.value || 0), 0) : null,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
