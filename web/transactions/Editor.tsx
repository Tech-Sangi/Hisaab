import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { api, send, npr, num, type Doc, type Kind, type Contact, type Product, type Warehouse } from '../api';
import { DateText, useApp, useData, refreshCompany } from '../context';
import { breakdown, lineDiscount, spreadBillDiscount, VAT_RATE } from '../vat';
import {
  LinePricing,
  PieceRows,
  tierPrice,
  ruleOf,
  areaLabel,
  completeSizes,
  completePieces,
  type Piece,
  type Size,
} from '../pricing';
import { ContactPicker, ProductPicker, WALK_IN } from '../quickadd';
import { ProductForm } from '../inventory/ProductForm';
import { Button, Empty, ErrorNotice, Field, kindLabel, PageHeading, Select } from '../components';
import { CashTransfer, Draft, Entry, Line, entry, line, movesStock, stockKinds } from './shared';
import { BillSummary } from './BillSummary';

export function Editor() {
  const { kind: rawKind } = useParams();
  const kind = rawKind as Kind | CashTransfer;
  const { me, t, calendar, warehouse: viewing } = useApp();
  // Stock can't be posted before the latest stock movement, so the date may not go earlier for these kinds.
  const stockFloor = movesStock.includes(kind) ? me.company.last_stock_date : null;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const editId = params.get('edit');
  const referenceId = params.get('reference') || '';
  const prefillProduct = params.get('product') || '';
  const quoteId = kind === 'sale' ? params.get('quote') || '' : '';
  const advanceId = kind === 'receipt' ? params.get('advance') || '' : '';
  const refundId = ['receipt', 'payment'].includes(kind) ? params.get('refund') || '' : '';
  const prefillWarehouse = params.get('warehouse') || '';
  const repeatId = kind === 'sale' ? params.get('repeat') || '' : '';
  // A new sale opens product-first, with payment chosen on purpose. Editing and quote conversion keep the full form.
  const quick = kind === 'sale' && !editId && !quoteId;
  const key = `hisaab.draft.v1.${me.tenant_id}.${me.id}.${kind}.${editId || referenceId || quoteId || advanceId || (refundId ? 'r-' + refundId : '') || (repeatId ? 'rp-' + repeatId : '') || (prefillProduct ? 'p-' + prefillProduct : '')}`;
  const initial: Draft = {
    date: me.today,
    due_date: '',
    contact_id: '',
    warehouse_id: prefillWarehouse,
    destination_id: '',
    reference_id: referenceId,
    notes: '',
    amount: '0',
    account: '1000',
    from_account: '1000',
    to_account: '1000',
    expense_account: '6000',
    cash_sale: !referenceId && !quoteId,
    adjustment: 'increase',
    lines: [prefillProduct ? { ...line(), product_id: prefillProduct } : line()],
    entries: [entry(), { ...entry(), account: '3000' }],
    allocation_id: '',
    allocation_amount: '0',
    ...(quick ? { pay_choice: '' as const, paid_now: '' } : {}),
  };
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      return saved && typeof saved.date === 'string' && Array.isArray(saved.lines) && Array.isArray(saved.entries)
        ? { ...initial, ...saved }
        : initial;
    } catch {
      return initial;
    }
  });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [bsDate, setBsDate] = useState('');
  const stockHint =
    stockFloor && draft.date < stockFloor
      ? t(
          `Stock has already moved on ${stockFloor}, so date this ${stockFloor} or later to post it.`,
          `मौज्दात ${stockFloor} मा सरिसकेको छ, त्यसैले प्रविष्ट गर्न ${stockFloor} वा पछिको मिति राख्नुहोस्।`,
        )
      : undefined;
  const [job, setJob] = useState({ track: false, date: '' });
  const [quickLine, setQuickLine] = useState<{ line: number; name: string } | null>(null);
  const [lineNotice, setLineNotice] = useState('');
  const stockRows = useData<{ product_id: string; warehouse_id: string; quantity: string }[]>('/stock');
  const canAddProduct = ['Owner', 'Accountant', 'Warehouse'].includes(me.role);
  const contacts = useData<Contact[]>('/contacts');
  const products = useData<Product[]>('/products');
  const warehouses = useData<Warehouse[]>('/warehouses');
  const docs = useData<Doc[]>('/documents');
  const editing = useData<Doc>(`/documents/${editId}`, !!editId);
  const source = useData<
    Doc & {
      job_status?: string | null;
      delivery_date?: string | null;
      advance_paid?: string | null;
      converted_to?: { id: string; number: string | null } | null;
    }
  >(`/documents/${quoteId || advanceId || refundId || repeatId}`, !!(quoteId || advanceId || refundId || repeatId));
  const referenced = useData<Doc>(`/documents/${referenceId}`, !!referenceId);
  const accounts = useData<{ code: string; name: string }[]>(
    '/accounts',
    ['journal', 'opening_balance'].includes(kind),
  );
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(draft));
  }, [key, draft]);
  useEffect(() => {
    if (editing.data && !localStorage.getItem(key + '.edited')) {
      const p = editing.data.payload as unknown as Partial<Draft>;
      setDraft(d => ({
        ...d,
        ...p,
        date: editing.data!.date,
        due_date: editing.data!.due_date || '',
        contact_id: editing.data!.contact_id || '',
        warehouse_id: editing.data!.warehouse_id || '',
        reference_id: editing.data!.reference_id || '',
        // Saved drafts keep every field, empty ones too: an empty charge name or kinds list means neither.
        lines: (p.lines || [line()]).map(l => ({
          ...l,
          charge_name: l.charge_name || undefined,
          pieces: l.pieces?.length ? l.pieces : undefined,
        })),
        entries: p.entries || [entry(), entry()],
      }));
      localStorage.setItem(key + '.edited', 'true');
    }
  }, [editing.data, key]);
  useEffect(() => {
    if (referenced.data && !draft.contact_id) applyReference(referenced.data);
  }, [referenced.data]);
  // Quotation -> invoice copies the customer, items, prices and job details. Advance -> receipt links the payment to the quotation.
  useEffect(() => {
    const q = source.data;
    if (!q || draft.reference_id === q.id) return;
    if (quoteId)
      setDraft(d => ({
        ...d,
        reference_id: q.id,
        contact_id: q.contact_id || '',
        warehouse_id: q.warehouse_id || d.warehouse_id,
        notes: d.notes || String(q.payload.notes || ''),
        prices_include_vat: Boolean(q.payload.prices_include_vat),
        lines: ((q.payload.lines || []) as Array<Record<string, string>>).map(x => ({
          ...line(),
          product_id: x.product_id,
          quantity: x.quantity,
          unit_price: x.unit_price,
          discount: x.discount || '0',
          tax_rate: Number(x.tax_rate) ? '13' : '0',
          description: x.description || '',
          sizes: (x as unknown as { sizes?: Size[] }).sizes,
          pieces: (x as unknown as { pieces?: Piece[] }).pieces,
          // Saved lines carry charge_name: '' when they aren't charges; only a named line is a service charge.
          charge_name: (x as unknown as { charge_name?: string }).charge_name || undefined,
        })),
      }));
    // Refund after a return: money goes back to the customer (or comes back from the supplier). The server caps it at what is owed.
    if (refundId) {
      setDraft(d => ({
        ...d,
        refund: true,
        warehouse_id: q.warehouse_id || d.warehouse_id,
        contact_id: q.contact_id || '',
        amount: d.amount !== '0' ? d.amount : q.total,
        notes: d.notes || `Refund for ${q.number || 'return'}`,
      }));
      return;
    }
    if (advanceId)
      setDraft(d => ({
        ...d,
        reference_id: q.id,
        contact_id: q.contact_id || '',
        notes: d.notes || `Advance for ${q.number || 'quotation'}`,
        amount: d.amount !== '0' ? d.amount : '',
      }));
  }, [source.data]);
  // Repeat as new draft: same customer, items, units and sizes at today's prices. Payments, dates, discounts, notes, number and
  // job status stay behind, and the original sale is only read.
  useEffect(() => {
    const q = source.data;
    if (!repeatId || !q || !products.data || draft.repeat_of === q.id) return;
    const today = (x: Record<string, unknown>) => {
      const p = products.data!.find(y => y.id === x.product_id);
      if (!p) return String(x.unit_price ?? '0');
      const unit = x.unit === 'pack' ? 'pack' : 'base';
      const tier = tierPrice(p, String(x.quantity ?? '0'), unit);
      // The same price a hand-picked line gets: the list price, or its quantity price.
      return tier ?? String(p.sale_price || '0');
    };
    setDraft(d => ({
      ...d,
      repeat_of: q.id,
      contact_id: q.contact_id || '',
      warehouse_id: q.warehouse_id || d.warehouse_id,
      lines: ((q.payload.lines || []) as Array<Record<string, unknown>>).map(x => ({
        ...line(),
        product_id: String(x.product_id || ''),
        quantity: String(Number(x.quantity ?? 1)),
        unit: x.unit === 'pack' ? 'pack' : 'base',
        description: String(x.description || ''),
        sizes: x.sizes as Size[] | undefined,
        pieces: x.pieces as Piece[] | undefined,
        charge_name: (x.charge_name as string | undefined) || undefined,
        tax_rate: vatOn ? '13' : '0',
        unit_price: today(x),
        repeat_old_price: String(x.unit_price ?? ''),
      })),
    }));
  }, [source.data, products.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (calendar === 'bs')
      api<{ bs: string }>(`/calendar?date=${draft.date}`)
        .then(x => setBsDate(x.bs))
        .catch(setError);
  }, [calendar, draft.date]);
  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(d => ({ ...d, [key]: value }));
  }
  const productOf = (x: Pick<Line, 'product_id'>) => products.data?.find(p => p.id === x.product_id);
  // Products priced by area on a sale or quotation: quantity and discount come from the sizes.
  const areaLine = (x: Pick<Line, 'product_id'>) =>
    ['sale', 'quotation'].includes(kind) && ruleOf(productOf(x))?.method === 'area';
  // Quantity prices follow the quantity until someone types their own price on the line.
  const priced = (x: Line): Line => {
    if (!['sale', 'quotation'].includes(kind) || x.price_manual) return x;
    const price = tierPrice(
      products.data?.find(p => p.id === x.product_id),
      x.quantity,
      x.unit,
    );
    return price === null ? x : { ...x, unit_price: price };
  };
  function updateLine(i: number, value: Partial<Line>) {
    setDraft(d => ({ ...d, lines: d.lines.map((x, j) => (j === i ? priced({ ...x, ...value }) : x)) }));
  }
  function applyReference(doc: Doc) {
    setDraft(d => ({
      ...d,
      reference_id: doc.id,
      contact_id: doc.contact_id || '',
      warehouse_id: doc.warehouse_id || '',
      ...(['sale_return', 'purchase_return'].includes(kind)
        ? {
            lines: ((doc.payload.lines || []) as Array<Record<string, string>>).map(x => ({
              ...line(),
              product_id: x.product_id,
              quantity: x.quantity,
              unit_price: x.unit_price,
            })),
          }
        : {}),
      ...(['receipt', 'payment'].includes(kind)
        ? (() => {
            // A part-paid sale passes what was handed over; otherwise collect everything still owed.
            const asked = Number(params.get('amount') || 0);
            const amount = asked > 0 && asked < Number(doc.outstanding) ? String(asked) : doc.outstanding;
            return { allocation_id: doc.id, allocation_amount: amount, amount };
          })()
        : {}),
      ...(kind === 'journal'
        ? { entries: ((doc.payload.entries || []) as Entry[]).map(x => ({ ...x, debit: x.credit, credit: x.debit })) }
        : {}),
    }));
  }
  const referenceKind =
    kind === 'sale_return'
      ? 'sale'
      : kind === 'purchase_bill' || kind === 'purchase_return'
        ? 'goods_receipt'
        : kind === 'journal'
          ? 'journal'
          : null;
  const showContact = [
    'sale',
    'quotation',
    'sale_return',
    'purchase_order',
    'goods_receipt',
    'purchase_bill',
    'purchase_return',
    'receipt',
    'payment',
  ].includes(kind);
  const refund = ['receipt', 'payment'].includes(kind) && !!draft.refund;
  const customer =
    ['sale', 'quotation', 'sale_return'].includes(kind) ||
    (kind === 'receipt' && !refund) ||
    (kind === 'payment' && refund);
  const showLines = stockKinds.includes(kind);
  const returnKind = kind.endsWith('return');
  const showAmount = ['receipt', 'payment', 'expense', 'cash_transfer'].includes(kind);
  const journal = ['journal', 'opening_balance'].includes(kind);
  const filteredContacts = (contacts.data || []).filter(
    c => c.kind === 'both' || c.kind === (customer ? 'customer' : 'supplier'),
  );
  // The warehouse follows the person: staff are held to theirs, an owner viewing one warehouse starts there, and a company with one
  // warehouse never asks. Where money has to belong somewhere, viewing all warehouses leaves it for the person to choose.
  const manyWarehouses = me.warehouses.length > 1;
  // Never guessed: with two or more warehouses and none chosen or being viewed, the person picks one.
  const settlesPayment = ['receipt', 'payment'].includes(kind) && (refund || !!draft.allocation_id);
  const settlesDocument = settlesPayment || (returnKind && !!draft.reference_id);
  const showWarehouse =
    showLines ||
    (['receipt', 'payment', 'expense', 'journal', 'opening_balance'].includes(kind) && manyWarehouses) ||
    kind === 'cash_transfer';
  const selectedWarehouse =
    me.warehouse_id || draft.warehouse_id || viewing || (manyWarehouses ? '' : me.warehouses[0]?.id || '');
  const warehouseMissing = showWarehouse && !settlesDocument && !selectedWarehouse;
  // With several warehouses and none chosen, the folded details start open: the warehouse is the one thing a sale cannot guess.
  const [detailsOpen] = useState(warehouseMissing);
  const missingText =
    kind === 'transfer'
      ? t('Choose the warehouse the goods leave from', 'सामान पठाउने गोदाम छान्नुहोस्')
      : ['sale', 'quotation'].includes(kind)
        ? t('Choose the warehouse for this sale', 'यो बिक्रीको गोदाम छान्नुहोस्')
        : ['purchase_order', 'goods_receipt', 'purchase_bill'].includes(kind)
          ? t('Choose the warehouse for this purchase', 'यो खरिदको गोदाम छान्नुहोस्')
          : showLines
            ? t('Choose the warehouse this stock is in', 'यो मौज्दात रहेको गोदाम छान्नुहोस्')
            : t('Choose the warehouse this money belongs to', 'यो रकम कुन गोदामको हो छान्नुहोस्');
  const [triedSave, setTriedSave] = useState(false);
  const backTo = kind === 'cash_transfer' ? '/accounting' : customer ? '/sales' : '/purchases';
  const stockFor: Record<string, number> = {};
  for (const r of stockRows.data || [])
    if (r.warehouse_id === selectedWarehouse)
      stockFor[r.product_id] = (stockFor[r.product_id] || 0) + Number(r.quantity);
  const estimate = draft.lines.reduce(
    (sum, x) => sum + Number(x.quantity || 0) * Number(x.unit_price || 0) - Number(x.discount || 0),
    0,
  );

  // Invoice maths: % discounts become rupees, the bill discount is shared across lines, VAT follows web/vat.ts (same as the server).
  const billable = ['sale', 'quotation'].includes(kind);
  const vatAllowed = billable && me.company.vat_registered;
  const vatOn = vatAllowed && (draft.vat_on ?? draft.lines.some(l => Number(l.tax_rate) === VAT_RATE));
  const calc = (() => {
    const gross = draft.lines.map(l => Number(l.quantity || 0) * Number(l.unit_price || 0));
    const lineErrors: string[] = [];
    const own = draft.lines.map((l, i) => {
      if (l.discount_mode === 'pct') {
        const v = Number(l.discount_pct || 0);
        if (v > 100) {
          lineErrors[i] = t("Discount can't be more than 100%", 'छुट 100% भन्दा बढी हुन सक्दैन');
          return 0;
        }
        return lineDiscount(Number(l.quantity || 0), Number(l.unit_price || 0), 'pct', v);
      }
      const v = Number(l.discount || 0);
      if (v > 0 && v > gross[i] + 0.001)
        lineErrors[i] = t("Discount can't be more than the line amount", 'छुट लाइनको रकमभन्दा बढी हुन सक्दैन');
      return v;
    });
    const after = gross.map((g, i) => Math.max(g - own[i], 0));
    const afterTotal = after.reduce((s, x) => s + x, 0);
    const billValue = Number(draft.bill_discount || 0);
    let billError = '';
    let billRs = draft.bill_discount_mode === 'pct' ? lineDiscount(1, afterTotal, 'pct', billValue) : billValue;
    if (draft.bill_discount_mode === 'pct' && billValue > 100) {
      billError = t("Discount can't be more than 100%", 'छुट 100% भन्दा बढी हुन सक्दैन');
      billRs = 0;
    } else if (billRs > 0 && billRs > afterTotal + 0.001) {
      billError = t("Bill discount can't be more than the bill", 'बिल छुट बिलभन्दा बढी हुन सक्दैन');
      billRs = 0;
    }
    const share = billable && billRs > 0 ? spreadBillDiscount(after, billRs) : after.map(() => 0);
    const discounts = own.map((d, i) => Math.round((d + share[i]) * 100) / 100);
    const rates = draft.lines.map(l => (vatOn && Number(l.tax_rate) === VAT_RATE ? VAT_RATE : 0));
    return {
      own,
      lineErrors,
      billRs,
      billError,
      discounts,
      rates,
      ...breakdown(gross, discounts, rates, vatOn && !!draft.prices_include_vat),
      invalid: billable && (lineErrors.some(Boolean) || !!billError),
    };
  })();
  // "Add line" sits under the last line; the new line's product box takes the cursor, so a long bill needs no scrolling back up.
  const lineList = useRef<HTMLDivElement>(null);
  const [focusNewLine, setFocusNewLine] = useState(false);
  // Up to six products from the newest posted sales, for one-tap entry on a new sale.
  const recent = (() => {
    if (!quick) return [];
    const seen: Product[] = [];
    for (const doc of docs.data || []) {
      if (doc.kind !== 'sale' || doc.status !== 'posted') continue;
      for (const x of (doc.payload.lines || []) as Array<{ product_id?: string }>) {
        const p = products.data?.find(q => q.id === x.product_id);
        if (p && !seen.includes(p)) seen.push(p);
        if (seen.length === 6) return seen;
      }
    }
    return seen;
  })();
  function addRecent(productId: string) {
    const blank = draft.lines.findIndex(x => !x.product_id);
    if (blank >= 0) updateLine(blank, { product_id: productId, quantity: draft.lines[blank].quantity || '1' });
    else set('lines', [...draft.lines, priced({ ...line(), product_id: productId, tax_rate: vatOn ? '13' : '0' })]);
  }
  function addLine() {
    set('lines', [...draft.lines, { ...line(), tax_rate: vatOn ? '13' : '0' }]);
    setFocusNewLine(true);
  }
  // A charge typed on the spot: a name and an amount. An empty first line makes way for it.
  function addCharge() {
    const charge: Line = { ...line(), charge_name: '', unit_price: '', tax_rate: vatOn ? '13' : '0' };
    const only = draft.lines.length === 1 && !draft.lines[0].product_id && draft.lines[0].charge_name === undefined;
    set('lines', only ? [charge] : [...draft.lines, charge]);
    setFocusNewLine(true);
  }
  useEffect(() => {
    if (!focusNewLine) return;
    setFocusNewLine(false);
    lineList.current?.lastElementChild?.querySelector<HTMLInputElement>('input')?.focus();
  }, [focusNewLine, draft.lines.length]);
  function toggleVat(on: boolean) {
    setDraft(d => ({
      ...d,
      vat_on: on,
      prices_include_vat: on ? d.prices_include_vat : false,
      lines: d.lines.map(l => ({ ...l, tax_rate: on ? '13' : '0' })),
    }));
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (quick) {
      if (draft.repeat_of && draft.lines.some(x => x.product_id && !productOf(x)))
        return setError(
          new Error(
            t(
              'Replace the products marked no longer sold before saving.',
              'सुरक्षित गर्नुअघि "अब बिक्रीमा छैन" भनिएका वस्तु बदल्नुहोस्।',
            ),
          ),
        );
      const choice = draft.pay_choice || '';
      const stop = (en: string, ne: string) => setError(new Error(t(en, ne)));
      if (!choice)
        return stop(
          'Choose how this sale was paid: cash, QR or cheque, part paid, or not paid yet.',
          'यो बिक्री कसरी तिरियो छान्नुहोस्: नगद, QR वा चेक, आंशिक, वा अझै तिरेको छैन।',
        );
      // Any chosen customer except the walk-in one, even before the contacts list has loaded.
      const named = !!draft.contact_id && contacts.data?.find(c => c.id === draft.contact_id)?.name !== WALK_IN;
      if ((choice === 'part' || choice === 'later') && !named)
        return stop(
          'Pick the customer who owes this. A sale on credit needs a named customer.',
          'बाँकी तिर्ने ग्राहक छान्नुहोस्। उधारो बिक्रीमा ग्राहकको नाम चाहिन्छ।',
        );
      // Plain amounts only (no "1e3"), up to two decimal places.
      const written = /^\d+(\.\d{1,2})?$/.test((draft.paid_now || '').trim());
      const now = Number(draft.paid_now || 0);
      if (choice === 'part' && !(written && now > 0 && now < calc.total))
        return stop(
          'Paid now must be more than zero and less than the total.',
          'अहिले तिरेको रकम शून्यभन्दा बढी र जम्माभन्दा कम हुनुपर्छ।',
        );
    }
    if (warehouseMissing) {
      setTriedSave(true);
      document.querySelector<HTMLDetailsElement>('details.more-details')?.setAttribute('open', '');
      document.querySelector<HTMLSelectElement>('[data-warehouse]')?.focus();
      return;
    }
    if (
      kind === 'cash_transfer' &&
      draft.destination_id === selectedWarehouse &&
      draft.from_account === draft.to_account
    ) {
      setError(
        new Error(
          t(
            'Choose where the money goes: a different cash or bank account, or another warehouse.',
            'रकम कहाँ जाने छान्नुहोस्: फरक नगद वा बैंक खाता, वा अर्को गोदाम।',
          ),
        ),
      );
      return;
    }
    const unsized = showLines
      ? draft.lines.findIndex(x => areaLine(x) && !completeSizes(ruleOf(productOf(x)), x.sizes).length)
      : -1;
    if (unsized >= 0) {
      setError(
        new Error(
          t(
            `Enter at least one size for line ${unsized + 1}: width, height and copies.`,
            `लाइन ${unsized + 1} को कम्तीमा एउटा नाप लेख्नुहोस्: चौडाइ, उचाइ र प्रति।`,
          ),
        ),
      );
      return;
    }
    setBusy(true);
    try {
      const canonicalDate =
        calendar === 'bs'
          ? (await api<{ ad: string }>(`/calendar?date=${encodeURIComponent(bsDate)}&calendar=bs`)).ad
          : draft.date;
      const payload = {
        kind,
        date: canonicalDate,
        due_date: draft.due_date || null,
        contact_id: showContact ? draft.contact_id : null,
        warehouse_id: settlesPayment && !refund ? null : selectedWarehouse || null,
        destination_id: ['transfer', 'cash_transfer'].includes(kind) ? draft.destination_id : null,
        ...(kind === 'cash_transfer' ? { from_account: draft.from_account, to_account: draft.to_account } : {}),
        reference_id: referenceKind
          ? draft.reference_id
          : ['sale', 'receipt'].includes(kind) && draft.reference_id
            ? draft.reference_id
            : null,
        notes: draft.notes,
        amount: showAmount ? draft.amount : '0',
        account: draft.account,
        expense_account: draft.expense_account,
        cash_sale: kind === 'sale' && draft.cash_sale,
        prices_include_vat: vatOn && !!draft.prices_include_vat,
        refund,
        vat_bill_number: kind === 'sale' && vatOn ? (draft.vat_bill_number || '').trim() : '',
        adjustment: draft.adjustment,
        lines: showLines
          ? draft.lines.map(
              (
                { sizes, pieces, price_manual: _m, discount_mode: _dm, discount_pct: _dp, repeat_old_price: _r, ...x },
                i,
              ) => {
                const sized = {
                  ...(areaLine(x) ? { sizes: completeSizes(ruleOf(productOf(x)), sizes) } : {}),
                  ...(pieces?.length && !areaLine(x) ? { pieces: completePieces(pieces) } : {}),
                  ...(x.charge_name !== undefined ? { charge_name: x.charge_name.trim(), quantity: '1' } : {}),
                };
                return billable
                  ? { ...x, ...sized, discount: String(calc.discounts[i]), tax_rate: String(calc.rates[i]) }
                  : { ...x, ...sized };
              },
            )
          : [],
        entries: journal ? draft.entries : [],
        allocations:
          ['receipt', 'payment'].includes(kind) && !refund && draft.allocation_id && Number(draft.allocation_amount) > 0
            ? [{ document_id: draft.allocation_id, amount: draft.allocation_amount }]
            : [],
      };
      const saved = editId
        ? await api<Doc>(`/documents/${editId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
            headers: { 'If-Match': String(editing.data?.version) },
          })
        : await send<Doc>('/documents', payload);
      // Job tracking sits outside the books, so it is saved separately once the record exists.
      if (!editId && quoteId && source.data?.job_status) {
        await api(`/documents/${saved.id}/job`, {
          method: 'PUT',
          body: JSON.stringify({ status: source.data.job_status, delivery_date: source.data.delivery_date || null }),
        }).catch(() => undefined);
        await api(`/documents/${quoteId}/job`, { method: 'PUT', body: JSON.stringify({ status: null }) }).catch(
          () => undefined,
        );
      } else if (!editId && job.track && ['sale', 'quotation'].includes(kind))
        await api(`/documents/${saved.id}/job`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'received', delivery_date: job.date || null }),
        }).catch(() => undefined);
      localStorage.removeItem(key);
      localStorage.removeItem(key + '.edited');
      // Part paid: keep the money handed over as a payment draft linked to the sale, so it is
      // stored with the books (not only in this page's address) and is there on any device.
      if (quick && !editId && draft.pay_choice === 'part')
        await send<Doc>('/documents', {
          kind: 'receipt',
          date: canonicalDate,
          due_date: null,
          contact_id: draft.contact_id,
          warehouse_id: null,
          destination_id: null,
          reference_id: saved.id,
          notes: '',
          amount: (draft.paid_now || '').trim(),
          account: draft.paid_account || '1000',
          lines: [],
          entries: [],
          allocations: [],
        });
      refreshCompany(cache, me.tenant_id);
      navigate(`/documents/${saved.id}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  if (kindLabel[kind] && !(me.document_kinds as string[]).includes(kind)) {
    return (
      <Empty
        title={t('Transaction unavailable', 'कारोबार उपलब्ध छैन')}
        description={t(
          'Your role cannot create this transaction. Choose an available action from the navigation.',
          'तपाईंको भूमिकाले यो कारोबार सिर्जना गर्न सक्दैन। मेनुबाट उपलब्ध काम छान्नुहोस्।',
        )}
      />
    );
  }
  if (!kindLabel[kind])
    return <Empty title="Unknown transaction" description="Choose a transaction type from the navigation." />;
  const DetailsWrap = quick ? 'details' : 'section';
  const warehouseName = warehouses.data?.find(w => w.id === selectedWarehouse)?.name || '';
  const contactField = showContact && (
    <ContactPicker
      label={customer ? t('Customer', 'ग्राहक') : t('Supplier', 'आपूर्तिकर्ता')}
      customer={customer}
      walkIn={['sale', 'quotation'].includes(kind) && !editId && !referenceId && !quoteId && contacts.isSuccess}
      contacts={filteredContacts}
      value={draft.contact_id}
      onChange={id => {
        set('contact_id', id);
        set('allocation_id', '');
        if (['receipt', 'payment'].includes(kind) && draft.allocation_id) set('warehouse_id', '');
      }}
    />
  );
  const payField =
    kind === 'sale' &&
    (() => {
      const paid =
        draft.pay_choice !== undefined
          ? draft.pay_choice
          : !draft.cash_sale
            ? 'later'
            : draft.account === '1010'
              ? 'qr'
              : 'cash';
      return (
        <fieldset className="pay-choice">
          <legend>{t('Paid by', 'भुक्तानी')}</legend>
          <div className="segmented pay-segmented">
            {(
              [
                ['cash', 'Cash', 'नगद'],
                ['qr', 'QR or cheque', 'QR वा चेक'],
                ['part', 'Part paid', 'आंशिक तिरेको'],
                ['later', 'Not paid yet', 'अझै तिरेको छैन (उधारो)'],
              ] as const
            )
              .filter(([value]) => quick || value !== 'part')
              .map(([value, en, ne]) => (
                <label key={value} className={paid === value ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="paid-by"
                    checked={paid === value}
                    onChange={() => {
                      if (quick) set('pay_choice', value);
                      set('cash_sale', value === 'cash' || value === 'qr');
                      if (value !== 'later') set('account', value === 'qr' ? '1010' : '1000');
                    }}
                  />
                  {t(en, ne)}
                </label>
              ))}
          </div>
        </fieldset>
      );
    })();
  const owedNow = Math.max(calc.total - Number(draft.paid_now || 0), 0);
  const paymentPanel = (
    <section className="panel form-panel quick-payment">
      <div className="section-heading">
        <h2>{t('Payment', 'भुक्तानी')}</h2>
        <span className="draft-marker">{t('Draft saved on this device', 'यस उपकरणमा मस्यौदा सुरक्षित')}</span>
      </div>
      {payField}
      <div className="form-grid">
        {contactField}
        {draft.pay_choice === 'part' && (
          <Field
            label={t('Paid now (NPR)', 'अहिले तिरेको (रु.)')}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={draft.paid_now || ''}
            onChange={e => set('paid_now', e.target.value)}
            hint={t(`Still owed after this: ${npr(owedNow)}`, `यसपछि बाँकी: ${npr(owedNow)}`)}
          />
        )}
        {draft.pay_choice === 'part' && (
          <Select
            label={t('Paid now by', 'अहिले तिरेको तरिका')}
            value={draft.paid_account || '1000'}
            onChange={e => set('paid_account', e.target.value as '1000' | '1010')}
          >
            <option value="1000">{t('Cash', 'नगद')}</option>
            <option value="1010">{t('QR, bank or cheque', 'QR, बैंक वा चेक')}</option>
          </Select>
        )}
      </div>
    </section>
  );
  const actions = (
    <div className="form-actions">
      <Link className="button quiet" to={backTo}>
        {t('Cancel', 'रद्द')}
      </Link>
      <Button
        type="submit"
        busy={busy}
        disabled={
          !navigator.onLine ||
          (showContact && contacts.isPending) ||
          (showLines && products.isPending) ||
          (showWarehouse && warehouses.isPending) ||
          (!!editId && editing.isPending) ||
          (!!referenceId && referenced.isPending) ||
          calc.invalid
        }
      >
        <Save size={16} />
        {editId ? t('Save changes', 'परिवर्तन राख्नुहोस्') : t('Save draft', 'मस्यौदा राख्नुहोस्')}
      </Button>
    </div>
  );
  const detailsPanel = (
    <DetailsWrap
      className={quick ? 'panel form-panel more-details' : 'panel form-panel'}
      open={quick && detailsOpen ? true : undefined}
    >
      {quick ? (
        <summary>
          <span>
            <strong>{t('Date and warehouse', 'मिति र गोदाम')}</strong>
            <small>
              <DateText value={draft.date} />
              {warehouseName ? `, ${warehouseName}` : ''}
            </small>
            {warehouseMissing && <small className="field-error">{missingText}</small>}
          </span>
          <span className="more-change">{t('Change', 'बदल्नुहोस्')}</span>
        </summary>
      ) : (
        <div className="section-heading">
          <h2>{t('Transaction details', 'कारोबार विवरण')}</h2>
          <span className="draft-marker">{t('Draft saved on this device', 'यस उपकरणमा मस्यौदा सुरक्षित')}</span>
        </div>
      )}
      <div className="form-grid">
        {!quick && contactField}
        {calendar === 'ad' ? (
          <Field
            label={t('Transaction date (AD)', 'कारोबार मिति (AD)')}
            type="date"
            required
            value={draft.date}
            min={stockFloor ?? undefined}
            max={me.today}
            onChange={e => set('date', e.target.value)}
            hint={stockHint}
          />
        ) : (
          <Field
            label={t('Transaction date (BS)', 'कारोबार मिति (BS)')}
            required
            value={bsDate}
            placeholder="2083-08-07"
            onChange={e => setBsDate(e.target.value)}
            onBlur={async () => {
              try {
                const x = await api<{ ad: string }>(`/calendar?date=${encodeURIComponent(bsDate)}&calendar=bs`);
                set('date', x.ad);
                setError(null);
              } catch (err) {
                setError(err);
              }
            }}
            hint={[`AD ${draft.date}`, stockHint].filter(Boolean).join('. ')}
          />
        )}
        {['sale', 'purchase_bill'].includes(kind) && (
          <Field
            label={t('Due date (AD)', 'भुक्तानी मिति (AD)')}
            type="date"
            min={draft.date}
            value={draft.due_date}
            onChange={e => set('due_date', e.target.value)}
            hint={t('Leave blank to use contact credit terms.', 'खाली राख्दा सम्पर्कको उधारो अवधि प्रयोग हुन्छ।')}
          />
        )}
        {showWarehouse && (
          <Select
            data-warehouse=""
            label={
              ['transfer', 'cash_transfer'].includes(kind)
                ? t('From warehouse', 'पठाउने गोदाम')
                : t('Warehouse', 'गोदाम')
            }
            value={selectedWarehouse}
            disabled={!!me.warehouse_id || settlesDocument}
            error={triedSave && warehouseMissing ? missingText : undefined}
            hint={
              settlesDocument
                ? t('Taken from the document this settles.', 'यो मिलान गरिएको कागजातबाट लिइएको।')
                : ['receipt', 'payment'].includes(kind)
                  ? t('Used when this does not settle an invoice or bill.', 'बीजक वा बिलमा मिलान नगरिएमा प्रयोग हुन्छ।')
                  : undefined
            }
            onChange={e => set('warehouse_id', e.target.value)}
          >
            {!settlesDocument && <option value="">{t('Choose a warehouse', 'गोदाम छान्नुहोस्')}</option>}
            {warehouses.data?.map(w => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        )}
        {kind === 'cash_transfer' && (
          <>
            <Select
              label={t('From account', 'पठाउने खाता')}
              value={draft.from_account}
              onChange={e => set('from_account', e.target.value as Draft['from_account'])}
            >
              <option value="1000">{t('Cash in hand', 'हातमा नगद')}</option>
              <option value="1010">{t('Bank account', 'बैंक खाता')}</option>
            </Select>
            <Select
              label={t('To warehouse', 'प्राप्त गर्ने गोदाम')}
              required
              value={draft.destination_id}
              onChange={e => set('destination_id', e.target.value)}
            >
              <option value="">{t('Choose a warehouse', 'गोदाम छान्नुहोस्')}</option>
              {warehouses.data?.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
            <Select
              label={t('To account', 'प्राप्त गर्ने खाता')}
              value={draft.to_account}
              onChange={e => set('to_account', e.target.value as Draft['to_account'])}
            >
              <option value="1000">{t('Cash in hand', 'हातमा नगद')}</option>
              <option value="1010">{t('Bank account', 'बैंक खाता')}</option>
            </Select>
          </>
        )}
        {kind === 'transfer' && (
          <Select
            label={t('To warehouse', 'प्राप्त गर्ने गोदाम')}
            required
            value={draft.destination_id}
            onChange={e => set('destination_id', e.target.value)}
          >
            <option value="">{t('Choose a different warehouse', 'अर्को गोदाम छान्नुहोस्')}</option>
            {warehouses.data
              ?.filter(w => w.id !== selectedWarehouse)
              .map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </Select>
        )}
        {referenceKind && (
          <Select
            label={t('Original document', 'मूल कागजात')}
            required
            value={draft.reference_id}
            onChange={e => {
              const doc = docs.data?.find(x => x.id === e.target.value);
              if (doc) applyReference(doc);
              else set('reference_id', '');
            }}
          >
            <option value="">{t('Select posted original', 'मूल प्रविष्ट कागजात छान्नुहोस्')}</option>
            {docs.data
              ?.filter(
                x =>
                  x.kind === referenceKind &&
                  x.status === 'posted' &&
                  (!draft.contact_id || x.contact_id === draft.contact_id),
              )
              .map(x => (
                <option key={x.id} value={x.id}>
                  {x.number} · {x.contact_name || kindLabel[x.kind][0]}
                </option>
              ))}
          </Select>
        )}
        {showAmount && (
          <>
            <Field
              label={t('Amount (NPR)', 'रकम (रु.)')}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="any"
              required
              value={draft.amount}
              onChange={e => set('amount', e.target.value)}
            />
            {kind !== 'cash_transfer' && (
              <Select
                label={kind === 'receipt' ? t('Paid with', 'भुक्तानी माध्यम') : t('Paid from', 'भुक्तानी स्रोत')}
                value={draft.account}
                onChange={e => set('account', e.target.value as Draft['account'])}
              >
                <option value="1000">{t('Cash', 'नगद')}</option>
                <option value="1010">{t('QR, bank or cheque', 'QR, बैंक वा चेक')}</option>
              </Select>
            )}
          </>
        )}
        {kind === 'expense' && (
          <Select
            label={t('Expense category', 'खर्चको प्रकार')}
            value={draft.expense_account}
            onChange={e => set('expense_account', e.target.value as Draft['expense_account'])}
          >
            <option value="6000">{t('Operating expenses', 'सञ्चालन खर्च')}</option>
            <option value="6100">{t('Rent and utilities', 'भाडा र उपयोगिता')}</option>
            <option value="6200">{t('Transport and delivery', 'ढुवानी')}</option>
          </Select>
        )}
        {kind === 'stock_adjustment' && (
          <Select
            label={t('Adjustment type', 'समायोजन प्रकार')}
            value={draft.adjustment}
            onChange={e => set('adjustment', e.target.value as Draft['adjustment'])}
          >
            <option value="increase">{t('Increase stock', 'मौज्दात बढाउने')}</option>
            <option value="decrease">{t('Decrease stock', 'मौज्दात घटाउने')}</option>
          </Select>
        )}
      </div>
      {['sale', 'quotation'].includes(kind) && !editId && (
        <div className="job-inline">
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={job.track}
              onChange={e => setJob(j => ({ ...j, track: e.target.checked }))}
            />
            {t('Track as a job (design, production, delivery)', 'कामको रूपमा ट्र्याक गर्नुहोस्')}
          </label>
          {job.track && (
            <div className="field">
              <label htmlFor="job-delivery">{t('Promised delivery date', 'दिने मिति')}</label>
              <input
                id="job-delivery"
                type="date"
                min={draft.date}
                value={job.date}
                onChange={e => setJob(j => ({ ...j, date: e.target.value }))}
              />
            </div>
          )}
        </div>
      )}
      {!quick && payField}
      {kind === 'purchase_bill' && (
        <div className="notice info">
          {t(
            'This bill settles the full goods receipt. It records the supplier payable without receiving stock again.',
            'यो बीजकले प्राप्त सामानको पूरा तिर्नुपर्ने रकम लेख्छ; मौज्दात दोहोरिँदैन।',
          )}
        </div>
      )}
      {returnKind && (
        <p className="muted">
          {t(
            'Returns use the original selling/purchase amount. Sales returns restore the original cost.',
            'फिर्तामा मूल मूल्य र बिक्री फिर्तामा मूल लागत प्रयोग हुन्छ।',
          )}
        </p>
      )}
    </DetailsWrap>
  );
  return (
    <>
      <Link className="back-link" to={backTo}>
        <ArrowLeft size={15} />
        {kind === 'cash_transfer'
          ? t('Back to accounting', 'लेखामा फर्कनुहोस्')
          : t('Back to transactions', 'कारोबारमा फर्कनुहोस्')}
      </Link>
      <PageHeading
        title={
          kind === 'cash_transfer'
            ? t('Move money between warehouses', 'गोदामबीच रकम सार्नुहोस्')
            : refund
              ? kind === 'payment'
                ? t('Refund to customer', 'ग्राहकलाई फिर्ता')
                : t('Refund from supplier', 'आपूर्तिकर्ताबाट फिर्ता')
              : `${editId ? t('Edit', 'सम्पादन') : t('New', 'नयाँ')} ${t(...kindLabel[kind])}`
        }
        description={t(
          'Save a draft, review the details, then post to your books.',
          'मस्यौदा राख्नुहोस्, विवरण जाँच गर्नुहोस् र प्रविष्ट गर्नुहोस्।',
        )}
      />
      {refund && (
        <div className="notice" role="status">
          {kind === 'payment'
            ? t(
                'Money you are giving back to this customer for returned goods. It clears what you owe them; it is not set against an invoice.',
                'फिर्ता गरिएको सामानबापत ग्राहकलाई फिर्ता दिएको रकम।',
              )
            : t(
                'Money this supplier is paying back for goods you returned. It clears what they owe you.',
                'फिर्ता गरिएको सामानबापत आपूर्तिकर्ताले फिर्ता दिएको रकम।',
              )}
        </div>
      )}
      {source.data && quoteId && (
        <div className="notice success" role="status">
          {t(
            `Converting ${source.data.number || 'quotation'}: customer, items, prices and job details were copied. Check them, then save.`,
            `${source.data.number || 'मूल्य प्रस्ताव'} बीजकमा बदल्दै: ग्राहक, वस्तु र मूल्य सारियो।`,
          )}
          {Number(source.data.advance_paid) > 0 && (
            <>
              {' '}
              {t(
                `Advance of ${npr(source.data.advance_paid || 0)} will be applied when you post.`,
                `${npr(source.data.advance_paid || 0)} अग्रिम पोस्ट गर्दा मिलाइन्छ।`,
              )}
            </>
          )}
        </div>
      )}
      {source.data && advanceId && (
        <div className="notice success" role="status">
          {t(
            `Advance payment for ${source.data.number || 'quotation'} (total ${npr(source.data.total)}${Number(source.data.advance_paid) > 0 ? `, ${npr(source.data.advance_paid || 0)} already paid` : ''}). It is applied to the invoice automatically.`,
            `${source.data.number || ''} को अग्रिम भुक्तानी। बीजक बनेपछि आफैं मिलाइन्छ।`,
          )}
        </div>
      )}
      <form
        onSubmit={save}
        className={quick ? 'editor-form quick-sale' : 'editor-form'}
        // A required field inside the folded "Date and warehouse" section would block saving out of sight: open it first.
        onInvalidCapture={e => {
          const folded = (e.target as HTMLElement).closest('details');
          if (folded && !folded.open) folded.open = true;
        }}
      >
        {!quick && detailsPanel}
        {showLines && (
          <section className="panel form-panel">
            <div className="section-heading">
              <h2>{t('Products', 'वस्तुहरू')}</h2>
            </div>
            {recent.length > 0 && (
              <div className="recent-products" role="group" aria-label={t('Recent products', 'भर्खरका वस्तु')}>
                <span>{t('Recent', 'भर्खरका')}</span>
                {recent.map(p => (
                  <button key={p.id} type="button" className="chip" onClick={() => addRecent(p.id)}>
                    <Plus size={14} aria-hidden />
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            {lineNotice && (
              <div className="notice success" role="status">
                {lineNotice}
              </div>
            )}
            <div className="line-items" ref={lineList}>
              {draft.lines.map((item, i) =>
                item.charge_name !== undefined ? (
                  <div className="line-item charge-line" key={i}>
                    <Field
                      className="charge-name"
                      label={`${t('Service charge', 'सेवा शुल्क')} ${i + 1}`}
                      required
                      maxLength={120}
                      placeholder={t('e.g. Design fee, Delivery', 'जस्तै: डिजाइन शुल्क, ढुवानी')}
                      value={item.charge_name}
                      onChange={e => updateLine(i, { charge_name: e.target.value })}
                    />
                    <Field
                      label={`${t('Amount', 'रकम')} ${i + 1}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      required
                      value={item.unit_price}
                      onChange={e => updateLine(i, { unit_price: e.target.value, quantity: '1', price_manual: true })}
                    />
                    {vatOn && (
                      <label className="checkbox-field line-vat">
                        <input
                          type="checkbox"
                          aria-label={`${t('VAT on line', 'लाइनमा VAT')} ${i + 1}`}
                          checked={Number(item.tax_rate) === VAT_RATE}
                          onChange={e => updateLine(i, { tax_rate: e.target.checked ? '13' : '0' })}
                        />
                        {t('VAT', 'VAT')}
                      </label>
                    )}
                    <button
                      className="icon-button remove-line"
                      type="button"
                      aria-label={`Remove service charge ${i + 1}`}
                      disabled={draft.lines.length === 1}
                      onClick={() =>
                        set(
                          'lines',
                          draft.lines.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ) : (
                  <div className="line-item" key={i}>
                    <ProductPicker
                      label={`${t('Product', 'वस्तु')} ${i + 1}`}
                      products={products.data || []}
                      loading={products.isPending}
                      failed={products.isError && !products.data}
                      value={item.product_id}
                      stock={stockFor}
                      usedIds={draft.lines.map(l => l.product_id)}
                      canCreate={canAddProduct}
                      onCreate={name => setQuickLine({ line: i, name })}
                      onSelect={p => {
                        // One line per product: picking one that is already on the invoice adds to that line instead.
                        const existing = draft.lines.findIndex((l, j) => j !== i && l.product_id === p.id);
                        if (existing >= 0) {
                          setDraft(d => ({
                            ...d,
                            lines: d.lines
                              .map((l, j) =>
                                j === existing
                                  ? {
                                      ...l,
                                      quantity: String(
                                        Number(l.quantity || 0) + (item.product_id ? 1 : Number(item.quantity || 1)),
                                      ),
                                    }
                                  : l,
                              )
                              .filter((_, j) => !(j === i && !item.product_id)),
                          }));
                          setLineNotice(
                            t(
                              `${p.name} is already on line ${existing + 1}; its quantity was increased.`,
                              `${p.name} लाइन ${existing + 1} मा पहिल्यै छ; परिमाण बढाइयो।`,
                            ),
                          );
                          return;
                        }
                        setLineNotice('');
                        updateLine(i, {
                          product_id: p.id,
                          unit_price: ['sale', 'quotation'].includes(kind)
                            ? String(p.sale_price || '0')
                            : item.unit_price,
                          sizes: undefined,
                          pieces: undefined,
                          price_manual: false,
                        });
                      }}
                    />
                    {draft.repeat_of && item.product_id && products.isSuccess && !productOf(item) && (
                      <p className="field-error" role="alert">
                        {t('No longer sold. Choose a product for this line.', 'अब बिक्रीमा छैन। यो लाइनको वस्तु छान्नुहोस्।')}
                      </p>
                    )}
                    {item.repeat_old_price && Number(item.repeat_old_price) !== Number(item.unit_price) && (
                      <p className="repeat-change">
                        {t(`was ${npr(item.repeat_old_price)}`, `पहिले ${npr(item.repeat_old_price)}`)}
                      </p>
                    )}
                    {areaLine(item) || item.pieces?.length ? (
                      <div className="field area-total">
                        <span>{`${t('Quantity', 'परिमाण')} ${i + 1}`}</span>
                        <output>
                          {item.quantity
                            ? t(
                                `Total ${num(item.quantity)} ${areaLine(item) ? areaLabel(ruleOf(productOf(item))) : productOf(item)?.unit || ''}`,
                                `जम्मा ${num(item.quantity)} ${areaLine(item) ? areaLabel(ruleOf(productOf(item))) : productOf(item)?.unit || ''}`,
                              )
                            : areaLine(item)
                              ? t('From the sizes below', 'तलका नापबाट')
                              : t('From the kinds below', 'तलका प्रकारबाट')}
                        </output>
                      </div>
                    ) : (
                      <Field
                        label={`${t('Quantity', 'परिमाण')} ${i + 1}`}
                        type="number"
                        inputMode="decimal"
                        min="0.0001"
                        step="any"
                        required
                        value={item.quantity}
                        onChange={e => updateLine(i, { quantity: e.target.value })}
                      />
                    )}
                    <Select
                      label={`${t('Unit', 'एकाइ')} ${i + 1}`}
                      value={item.unit}
                      disabled={!!item.pieces?.length}
                      onChange={e => updateLine(i, { unit: e.target.value as Line['unit'] })}
                    >
                      <option value="base">
                        {products.data?.find(p => p.id === item.product_id)?.unit || t('Base unit', 'आधार एकाइ')}
                      </option>
                      <option value="pack">
                        {t('Pack', 'प्याक')} (×{products.data?.find(p => p.id === item.product_id)?.pack_size || 1})
                      </option>
                    </Select>
                    {!returnKind &&
                      kind !== 'transfer' &&
                      !(kind === 'stock_adjustment' && draft.adjustment === 'decrease') && (
                        <>
                          <Field
                            label={`${t('Unit price', 'प्रति एकाइ मूल्य')} ${i + 1}`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            required
                            value={item.unit_price}
                            onChange={e => updateLine(i, { unit_price: e.target.value, price_manual: true })}
                          />
                          {areaLine(item) ? null : billable ? (
                            <div className="field discount-field">
                              <label htmlFor={`discount-${i}`}>{`${t('Discount', 'छुट')} ${i + 1}`}</label>
                              <div className="discount-input">
                                <input
                                  id={`discount-${i}`}
                                  type="number"
                                  min="0"
                                  step="any"
                                  inputMode="decimal"
                                  value={item.discount_mode === 'pct' ? (item.discount_pct ?? '') : item.discount}
                                  aria-invalid={!!calc.lineErrors[i]}
                                  aria-describedby={`discount-${i}-note`}
                                  onChange={e =>
                                    updateLine(
                                      i,
                                      item.discount_mode === 'pct'
                                        ? { discount_pct: e.target.value }
                                        : { discount: e.target.value },
                                    )
                                  }
                                />
                                <ModeToggle
                                  label={`${t('Discount type', 'छुट प्रकार')} ${i + 1}`}
                                  mode={item.discount_mode || 'rs'}
                                  onChange={mode => updateLine(i, { discount_mode: mode })}
                                />
                              </div>
                              {calc.lineErrors[i] ? (
                                <small id={`discount-${i}-note`} className="field-error" role="alert">
                                  {calc.lineErrors[i]}
                                </small>
                              ) : item.discount_mode === 'pct' && calc.own[i] > 0 ? (
                                <small id={`discount-${i}-note`}>= {npr(calc.own[i])}</small>
                              ) : null}
                            </div>
                          ) : (
                            <Field
                              label={`${t('Discount', 'छुट')} ${i + 1}`}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              value={item.discount}
                              onChange={e => updateLine(i, { discount: e.target.value })}
                            />
                          )}
                          {vatOn && (
                            <label className="checkbox-field line-vat">
                              <input
                                type="checkbox"
                                aria-label={`${t('VAT on line', 'लाइनमा VAT')} ${i + 1}`}
                                checked={Number(item.tax_rate) === VAT_RATE}
                                onChange={e => updateLine(i, { tax_rate: e.target.checked ? '13' : '0' })}
                              />
                              {t('VAT', 'VAT')}
                            </label>
                          )}
                        </>
                      )}
                    {['sale', 'quotation'].includes(kind) && (
                      <LinePricing
                        product={products.data?.find(p => p.id === item.product_id)}
                        item={item}
                        index={i}
                        onChange={value => updateLine(i, value)}
                      />
                    )}
                    {['sale', 'quotation'].includes(kind) &&
                      !!item.product_id &&
                      !areaLine(item) &&
                      (item.pieces?.length ? (
                        <PieceRows
                          item={item}
                          index={i}
                          unit={productOf(item)?.unit || 'piece'}
                          onChange={value => updateLine(i, value)}
                        />
                      ) : (
                        <button
                          type="button"
                          className="text-button add-kinds"
                          aria-label={`Split line ${i + 1} into kinds`}
                          onClick={() =>
                            updateLine(i, {
                              unit: 'base',
                              pieces: [
                                {
                                  label: '',
                                  copies:
                                    Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0
                                      ? item.quantity
                                      : '1',
                                },
                              ],
                            })
                          }
                        >
                          <Plus size={14} aria-hidden />
                          {t(
                            'Split into kinds, e.g. birthday card and entry card',
                            'प्रकारमा छुट्याउनुहोस्, जस्तै: जन्मदिन र प्रवेश कार्ड',
                          )}
                        </button>
                      ))}
                    {['sale', 'quotation', 'purchase_order', 'sale_return'].includes(kind) && (
                      <Field
                        className="line-description-input"
                        label={t('Job details (optional)', 'कामको विवरण (ऐच्छिक)')}
                        aria-label={`${t('Job details', 'कामको विवरण')} ${i + 1}`}
                        placeholder={t('e.g. 500 cards, 2-colour, matte finish', 'जस्तै: 500 कार्ड, दुई रङ, म्याट')}
                        maxLength={300}
                        value={item.description || ''}
                        onChange={e => updateLine(i, { description: e.target.value })}
                      />
                    )}
                    <button
                      className="icon-button remove-line"
                      type="button"
                      aria-label={`Remove product ${i + 1}`}
                      disabled={draft.lines.length === 1}
                      onClick={() =>
                        set(
                          'lines',
                          draft.lines.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ),
              )}
            </div>
            <div className="add-line-row">
              <Button type="button" className="button quiet" onClick={addLine}>
                <Plus size={15} />
                {t('Add line', 'लाइन थप्नुहोस्')}
              </Button>
              {['sale', 'quotation'].includes(kind) && (
                <Button type="button" className="button quiet" onClick={addCharge}>
                  <Plus size={15} />
                  {t('Add service charge', 'सेवा शुल्क थप्नुहोस्')}
                </Button>
              )}
            </div>
            {billable ? (
              <BillSummary
                calc={calc}
                draft={draft}
                set={set}
                vatAllowed={vatAllowed}
                vatOn={vatOn}
                kind={kind}
                toggleVat={toggleVat}
              />
            ) : (
              !returnKind &&
              kind !== 'transfer' && (
                <div className="editor-total">
                  <span>
                    {t(
                      'Estimated net total; final amounts calculated on posting',
                      'अनुमानित खुद रकम; अन्तिम हिसाब प्रविष्ट गर्दा',
                    )}
                  </span>
                  <strong>{npr(estimate)}</strong>
                </div>
              )
            )}
          </section>
        )}
        {quick && paymentPanel}
        {quick && detailsPanel}
        {journal && (
          <section className="panel form-panel">
            <div className="section-heading">
              <h2>{t('Journal entries', 'जर्नल लाइन')}</h2>
              <button
                type="button"
                className="button quiet"
                onClick={() => set('entries', [...draft.entries, entry()])}
              >
                <Plus size={15} />
                {t('Add entry', 'लाइन थप्नुहोस्')}
              </button>
            </div>
            {draft.entries.map((x, i) => (
              <div className="journal-input-row" key={i}>
                <Select
                  label={`${t('Account', 'खाता')} ${i + 1}`}
                  value={x.account}
                  onChange={e =>
                    set(
                      'entries',
                      draft.entries.map((x, j) => (j === i ? { ...x, account: e.target.value } : x)),
                    )
                  }
                >
                  {accounts.data
                    ?.filter(a => a.code !== '1200')
                    .map(a => (
                      <option key={a.code} value={a.code}>
                        {a.code} {a.name}
                      </option>
                    ))}
                </Select>
                <Field
                  label={`${t('Debit', 'डेबिट')} ${i + 1}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={x.debit}
                  onChange={e =>
                    set(
                      'entries',
                      draft.entries.map((x, j) => (j === i ? { ...x, debit: e.target.value } : x)),
                    )
                  }
                />
                <Field
                  label={`${t('Credit', 'क्रेडिट')} ${i + 1}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={x.credit}
                  onChange={e =>
                    set(
                      'entries',
                      draft.entries.map((x, j) => (j === i ? { ...x, credit: e.target.value } : x)),
                    )
                  }
                />
                {['1100', '2000'].includes(x.account) && (
                  <Select
                    label={`Contact ${i + 1}`}
                    value={x.contact_id || ''}
                    required
                    onChange={e =>
                      set(
                        'entries',
                        draft.entries.map((x, j) => (j === i ? { ...x, contact_id: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="">Select contact</option>
                    {contacts.data?.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                )}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove entry ${i + 1}`}
                  disabled={draft.entries.length <= 2}
                  onClick={() =>
                    set(
                      'entries',
                      draft.entries.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
            <div className="editor-total">
              <span>{t('Debits / credits', 'डेबिट / क्रेडिट')}</span>
              <strong>
                {npr(draft.entries.reduce((s, x) => s + Number(x.debit), 0))} /{' '}
                {npr(draft.entries.reduce((s, x) => s + Number(x.credit), 0))}
              </strong>
            </div>
          </section>
        )}
        {['receipt', 'payment'].includes(kind) && !refund && (
          <section className="panel form-panel">
            <h2>{t('Allocate to an invoice', 'बीजकमा रकम मिलान')}</h2>
            <p>
              {t(
                'Any unallocated amount remains as a customer or supplier advance.',
                'मिलान नभएको रकम अग्रिमका रूपमा सुरक्षित हुन्छ।',
              )}
            </p>
            <div className="form-grid">
              <Select
                label={t('Invoice to settle (optional)', 'मिलान गर्ने बीजक (वैकल्पिक)')}
                value={draft.allocation_id}
                onChange={e => {
                  set('allocation_id', e.target.value);
                  const doc = docs.data?.find(d => d.id === e.target.value);
                  if (doc) {
                    set('allocation_amount', String(Math.min(Number(doc.outstanding), Number(draft.amount))));
                    if (doc.warehouse_id) set('warehouse_id', doc.warehouse_id);
                  } else set('warehouse_id', '');
                }}
              >
                <option value="">{t('Keep as unallocated advance', 'अग्रिमका रूपमा राख्नुहोस्')}</option>
                {docs.data
                  ?.filter(
                    x =>
                      x.status === 'posted' &&
                      x.contact_id === draft.contact_id &&
                      x.kind === (kind === 'receipt' ? 'sale' : 'purchase_bill') &&
                      Number(x.outstanding) > 0,
                  )
                  .map(x => (
                    <option key={x.id} value={x.id}>
                      {x.number} ({npr(x.outstanding)})
                    </option>
                  ))}
              </Select>
              {draft.allocation_id && (
                <Field
                  label={t('Allocation amount', 'मिलान रकम')}
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="any"
                  value={draft.allocation_amount}
                  onChange={e => set('allocation_amount', e.target.value)}
                />
              )}
            </div>
          </section>
        )}
        <section className="panel form-panel">
          <label className="field">
            <span>{t('Notes', 'टिप्पणी')}</span>
            <textarea rows={3} value={draft.notes} onChange={e => set('notes', e.target.value)} maxLength={2000} />
          </label>
          <div className="notice info">
            {t(
              'Internal accounting record. VAT/tax invoice issuance is disabled pending verification.',
              'आन्तरिक लेखा विवरण। प्रमाणीकरण नभएसम्म कर बीजक बन्द छ।',
            )}
          </div>
          <ErrorNotice error={error || contacts.error || products.error || warehouses.error || editing.error} />
          {!quick && actions}
        </section>
        {quick && (
          <div className="sticky-actions">
            <span className="sticky-total">
              {t('Total', 'जम्मा')}{' '}
              {/* Keyed by the amount, so a change replays the tick and the eye catches the new total. */}
              <strong className="numeric total-tick" key={calc.total}>
                {npr(calc.total)}
              </strong>
            </span>
            {actions}
          </div>
        )}
      </form>
      {quickLine && (
        // The same product form as Inventory, so every detail can be set while billing.
        <ProductForm
          initialName={quickLine.name}
          opening={{ warehouseId: selectedWarehouse }}
          onClose={() => setQuickLine(null)}
          onCreated={(p, stockWarehouse) => {
            updateLine(quickLine.line, {
              product_id: p.id,
              unit_price: ['sale', 'quotation'].includes(kind)
                ? String(p.sale_price || '0')
                : draft.lines[quickLine.line]?.unit_price,
              sizes: undefined,
              pieces: undefined,
              price_manual: false,
            });
            // Stock just put in a warehouse is where this sale has to come from.
            if (stockWarehouse && !selectedWarehouse) setDraft(d => ({ ...d, warehouse_id: stockWarehouse }));
          }}
        />
      )}
    </>
  );
}

export function ModeToggle({
  label,
  mode,
  onChange,
}: {
  label: string;
  mode: 'rs' | 'pct';
  onChange: (mode: 'rs' | 'pct') => void;
}) {
  return (
    <div className="mode-toggle" role="group" aria-label={label}>
      {(['pct', 'rs'] as const).map(m => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => onChange(m)}>
          {m === 'pct' ? '%' : 'Rs'}
        </button>
      ))}
    </div>
  );
}
