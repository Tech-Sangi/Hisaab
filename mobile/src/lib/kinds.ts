import type { Kind, Me } from './api';

/* The same names the website uses (web/components.tsx), so a counter clerk and the owner at the desk say the same thing. */
export const kindLabel: Record<string, [string, string]> = {
  sale: ['Sales invoice', 'बिक्री बीजक'], quotation: ['Quotation', 'मूल्य प्रस्ताव'], purchase_order: ['Purchase order', 'खरिद आदेश'],
  goods_receipt: ['Goods receipt', 'सामान प्राप्ति'], purchase_bill: ['Supplier bill', 'आपूर्तिकर्ता बीजक'], sale_return: ['Sales return', 'बिक्री फिर्ता'],
  purchase_return: ['Purchase return', 'खरिद फिर्ता'], receipt: ['Customer receipt', 'ग्राहकबाट प्राप्ति'], payment: ['Supplier payment', 'आपूर्तिकर्तालाई भुक्तानी'],
  expense: ['Expense', 'खर्च'], journal: ['Journal entry', 'जर्नल प्रविष्टि'], opening_balance: ['Opening balances', 'सुरु मौज्दात'],
  opening_stock: ['Opening stock', 'सुरु सामान'], stock_adjustment: ['Stock adjustment', 'मौज्दात समायोजन'], transfer: ['Stock transfer', 'मौज्दात स्थानान्तरण'],
  cash_transfer: ['Money moved', 'रकम सारिएको'],
};

export const salesKinds = ['sale', 'quotation', 'receipt', 'sale_return'];
export const purchaseKinds = ['purchase_order', 'goods_receipt', 'purchase_bill', 'payment', 'purchase_return'];
export const stockKinds = ['sale', 'quotation', 'purchase_order', 'goods_receipt', 'sale_return', 'purchase_return', 'opening_stock', 'stock_adjustment', 'transfer'];

export const isFinance = (me: Me) => ['Owner', 'Accountant', 'Viewer'].includes(me.role);
export const canPost = (me: Me) => me.role !== 'Viewer';
export const can = (me: Me, kind: Kind) => (me.document_kinds as string[]).includes(kind);

export const roleLabel: Record<string, [string, string]> = {
  Owner: ['Owner', 'मालिक'], Accountant: ['Accountant', 'लेखापाल'], Sales: ['Sales / billing', 'बिक्री / बिलिङ'],
  Warehouse: ['Warehouse', 'गोदाम'], Viewer: ['Viewer (read only)', 'हेर्ने मात्र'],
};

/* What a sale's payment status looks like to a person at the counter. */
export function docState(doc: { kind: string; status: string; outstanding?: string; total?: string; due_date?: string | null }, today: string) {
  if (doc.status === 'draft') return 'draft';
  if (doc.status === 'void') return 'void';
  if (['sale', 'purchase_bill'].includes(doc.kind)) {
    if (Number(doc.outstanding ?? 0) <= 0) return 'paid';
    if (doc.due_date && doc.due_date < today) return 'overdue';
    return 'open';
  }
  return 'posted';
}
