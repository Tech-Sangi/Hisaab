import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react-native';
import { api, idempotencyKey, send, type Contact, type Doc, type Kind, type Product, type Warehouse } from '../../../lib/api';
import { refreshCompany, useApp, useData } from '../../../lib/session';
import { kindLabel, stockKinds } from '../../../lib/kinds';
import { npr } from '../../../lib/format';
import { getJSON, setJSON } from '../../../lib/storage';
import { useOutbox } from '../../../features/outbox/useOutbox';
import { VAT_RATE } from '../../../../../web/vat';
import { invoiceTotals, type DiscountError } from '../../../features/bills/invoiceMath';
import { Button, Card, Empty, ErrorNotice, Field, Header, IconButton, Notice, Screen, SectionTitle, Segmented, Select, SwitchRow, Txt } from '../../../ui/kit';
import { DateField } from '../../../ui/DateField';
import { DueTerms } from '../../../features/bills/DueTerms';
import { useOnline } from '../../../ui/Offline';
import { space } from '../../../ui/theme';
import { BillStrip } from '../../../features/bills/BillStrip';
import { blankLine, LineCard, type Line } from '../../../features/bills/LineCard';
import { ContactPicker, ProductSheet } from '../../../features/bills/pickers';
import { completeSizes, ruleOf, tierPrice } from '../../../features/bills/pricing';

type Entry = { account: string; debit: string; credit: string; contact_id: string | null };
type Acct = '1000' | '1010';
type Draft = {
  refund?: boolean; date: string; due_date: string; contact_id: string; warehouse_id: string; destination_id: string; reference_id: string; notes: string; amount: string;
  account: Acct; from_account: Acct; to_account: Acct; expense_account: '6000' | '6100' | '6200'; cash_sale: boolean; adjustment: 'increase' | 'decrease';
  lines: Line[]; entries: Entry[]; allocation_id: string; allocation_amount: string; prices_include_vat?: boolean; vat_bill_number?: string; vat_on?: boolean;
  bill_discount?: string; bill_discount_mode?: 'rs' | 'pct'; job_track?: boolean; job_date?: string;
  repeat_of?: string; repeat_changed?: number;
};
const entry = (account = '1000'): Entry => ({ account, debit: '0', credit: '0', contact_id: null });

/*
 * New (or edit a draft of) any transaction the website can record, with the same rules and the same
 * payload, so a bill saved here is exactly what the website would have saved. The draft is kept on the
 * phone while it is being written and removed once the server has it.
 */
export default function Editor() {
  const params = useLocalSearchParams<{ kind: string; edit?: string; reference?: string; quote?: string; advance?: string; refund?: string; product?: string; warehouse?: string; contact?: string; repeat?: string }>();
  const kind = params.kind as Kind;
  const editId = params.edit || ''; const referenceId = params.reference || ''; const prefillProduct = params.product || '';
  const quoteId = kind === 'sale' ? params.quote || '' : ''; const advanceId = kind === 'receipt' ? params.advance || '' : '';
  const refundId = ['receipt', 'payment'].includes(kind) ? params.refund || '' : ''; const prefillWarehouse = params.warehouse || ''; const prefillContact = params.contact || '';
  const repeatId = kind === 'sale' ? params.repeat || '' : '';
  const { me, t, colors, warehouse: viewing } = useApp();
  const cache = useQueryClient();
  const online = useOnline();
  const outbox = useOutbox();

  const key = `draft.v1.${me.tenant_id}.${me.id}.${kind}.${editId || referenceId || quoteId || advanceId || (refundId ? 'r-' + refundId : '') || (repeatId ? 'rp-' + repeatId : '') || (prefillProduct ? 'p-' + prefillProduct : '') || (prefillContact ? 'c-' + prefillContact : '')}`;
  const initial: Draft = useMemo(() => ({
    date: me.today, due_date: '', contact_id: prefillContact, warehouse_id: prefillWarehouse, destination_id: '', reference_id: referenceId, notes: '', amount: '', account: '1000', from_account: '1000', to_account: '1000',
    expense_account: '6000', cash_sale: !referenceId && !quoteId && !prefillContact, adjustment: 'increase', lines: prefillProduct ? [{ ...blankLine(), product_id: prefillProduct }] : [],
    entries: [entry(), entry('3000')], allocation_id: '', allocation_amount: '0',
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<Draft>(initial);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'' | 'save' | 'post'>('');
  const [tried, setTried] = useState(false);
  const [picker, setPicker] = useState<number | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const loadedEdit = useRef(false);

  // Restore a draft left on this phone (the app was closed, the battery died).
  useEffect(() => { getJSON<Draft>(key).then(saved => { if (saved && typeof saved.date === 'string' && Array.isArray(saved.lines)) setDraft(d => ({ ...d, ...saved })); setRestored(true); }); }, [key]);
  useEffect(() => { if (restored) setJSON(key, draft); }, [key, draft, restored]);

  const contacts = useData<Contact[]>('/contacts');
  const products = useData<Product[]>('/products');
  const warehouses = useData<Warehouse[]>('/warehouses');
  const stockRows = useData<{ product_id: string; warehouse_id: string; quantity: string }[]>('/stock');
  const docs = useData<Doc[]>('/documents');
  const editing = useData<Doc>(`/documents/${editId}`, !!editId);
  const source = useData<Doc>(`/documents/${quoteId || advanceId || refundId || repeatId}`, !!(quoteId || advanceId || refundId || repeatId));
  const referenced = useData<Doc>(`/documents/${referenceId}`, !!referenceId);
  const accounts = useData<{ code: string; name: string }[]>('/accounts', ['journal', 'opening_balance'].includes(kind));

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft(d => ({ ...d, [k]: v }));
  const productOf = (x: Pick<Line, 'product_id'>) => products.data?.find(p => p.id === x.product_id);
  const areaLine = (x: Pick<Line, 'product_id'>) => ['sale', 'quotation'].includes(kind) && ruleOf(productOf(x))?.method === 'area';
  const priced = (x: Line): Line => {
    if (!['sale', 'quotation'].includes(kind) || x.price_manual) return x;
    const price = tierPrice(productOf(x), x.quantity, x.unit);
    return price === null ? x : { ...x, unit_price: price };
  };
  const updateLine = (i: number, v: Partial<Line>) => setDraft(d => ({ ...d, lines: d.lines.map((x, j) => j === i ? priced({ ...x, ...v }) : x) }));

  function applyReference(doc: Doc) {
    setDraft(d => ({
      ...d, reference_id: doc.id, contact_id: doc.contact_id || '', warehouse_id: doc.warehouse_id || '',
      ...(['sale_return', 'purchase_return'].includes(kind) ? { lines: ((doc.payload.lines || []) as Record<string, string>[]).map(x => ({ ...blankLine(), product_id: x.product_id, quantity: x.quantity, unit_price: x.unit_price })) } : {}),
      ...(['receipt', 'payment'].includes(kind) ? { allocation_id: doc.id, allocation_amount: doc.outstanding, amount: doc.outstanding } : {}),
      ...(kind === 'journal' ? { entries: ((doc.payload.entries || []) as Entry[]).map(x => ({ ...x, debit: x.credit, credit: x.debit })) } : {}),
    }));
  }

  useEffect(() => {
    const e = editing.data;
    if (!e || loadedEdit.current) return;
    loadedEdit.current = true;
    const p = e.payload as unknown as Partial<Draft>;
    setDraft(d => ({ ...d, ...p, amount: String(p.amount ?? d.amount), date: e.date, due_date: e.due_date || '', contact_id: e.contact_id || '', warehouse_id: e.warehouse_id || '', reference_id: e.reference_id || '', lines: p.lines || [], entries: p.entries || [entry(), entry()] }));
  }, [editing.data]);
  // These three copy a document fetched from the server into the form once it arrives (edit, reference, quote):
  // starting state from loaded data is what effects are for here.
  useEffect(() => { if (referenced.data && !draft.contact_id) applyReference(referenced.data); }, [referenced.data]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => {
    const q = source.data;
    if (!q || draft.reference_id === q.id) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above: the quotation's contents arrive from the server
    if (quoteId) setDraft(d => ({ ...d, reference_id: q.id, contact_id: q.contact_id || '', warehouse_id: q.warehouse_id || d.warehouse_id, cash_sale: false, notes: d.notes || String(q.payload.notes || ''), prices_include_vat: Boolean(q.payload.prices_include_vat),
      lines: ((q.payload.lines || []) as Record<string, string>[]).map(x => ({ ...blankLine(), product_id: x.product_id, quantity: x.quantity, unit_price: x.unit_price, discount: x.discount || '0', tax_rate: Number(x.tax_rate) ? '13' : '0', description: x.description || '', sizes: (x as unknown as { sizes?: Line['sizes'] }).sizes })) }));
    if (refundId) { setDraft(d => ({ ...d, refund: true, warehouse_id: q.warehouse_id || d.warehouse_id, contact_id: q.contact_id || '', amount: d.amount && d.amount !== '0' ? d.amount : q.total, notes: d.notes || `Refund for ${q.number || 'return'}` })); return; }
    if (advanceId) setDraft(d => ({ ...d, reference_id: q.id, contact_id: q.contact_id || '', notes: d.notes || `Advance for ${q.number || 'quotation'}` }));
  }, [source.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Repeat as a new draft: the same customer, items, units and sizes at today's prices, as on the website.
  // Payments, dates, discounts, notes and the number stay behind; the old sale is only read.
  useEffect(() => {
    const q = source.data;
    if (!repeatId || !q || !products.data || draft.repeat_of === q.id) return;
    let changed = 0;
    const lines = ((q.payload.lines || []) as Record<string, unknown>[]).map(x => {
      const p = products.data!.find(y => y.id === x.product_id);
      const unit: Line['unit'] = x.unit === 'pack' ? 'pack' : 'base';
      const quantity = String(Number(x.quantity ?? 1));
      const price = p ? (tierPrice(p, quantity, unit) ?? String(p.sale_price || '0')) : String(x.unit_price ?? '0');
      if (Number(price) !== Number(x.unit_price ?? 0)) changed += 1;
      return { ...blankLine(), product_id: String(x.product_id || ''), quantity, unit, description: String(x.description || ''), sizes: x.sizes as Line['sizes'], tax_rate: vatOn ? '13' : '0', unit_price: price };
    });
    // Paid the same way as before: a credit sale stays on the customer's account, a cash or QR sale stays paid at once.
    const paidNow = Boolean(q.payload.cash_sale);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the old sale's contents arrive from the server
    setDraft(d => ({ ...d, repeat_of: q.id, repeat_changed: changed, contact_id: q.contact_id || '', warehouse_id: q.warehouse_id || d.warehouse_id, lines,
      cash_sale: paidNow, ...(paidNow ? { account: q.payload.account === '1010' ? '1010' : '1000' } : {}) }));
  }, [source.data, products.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const referenceKind = kind === 'sale_return' ? 'sale' : kind === 'purchase_bill' || kind === 'purchase_return' ? 'goods_receipt' : kind === 'journal' ? 'journal' : null;
  const showContact = ['sale', 'quotation', 'sale_return', 'purchase_order', 'goods_receipt', 'purchase_bill', 'purchase_return', 'receipt', 'payment'].includes(kind);
  const refund = ['receipt', 'payment'].includes(kind) && !!draft.refund;
  const customer = ['sale', 'quotation', 'sale_return'].includes(kind) || (kind === 'receipt' && !refund) || (kind === 'payment' && refund);
  const showLines = stockKinds.includes(kind);
  const returnKind = kind.endsWith('return');
  const showAmount = ['receipt', 'payment', 'expense', 'cash_transfer'].includes(kind);
  const journal = ['journal', 'opening_balance'].includes(kind);
  const filteredContacts = (contacts.data || []).filter(c => c.kind === 'both' || c.kind === (customer ? 'customer' : 'supplier'));
  const manyWarehouses = me.warehouses.length > 1;
  const settlesPayment = ['receipt', 'payment'].includes(kind) && (refund || !!draft.allocation_id);
  const settlesDocument = settlesPayment || (returnKind && !!draft.reference_id);
  const showWarehouse = showLines || (['receipt', 'payment', 'expense', 'journal', 'opening_balance'].includes(kind) && manyWarehouses) || kind === 'cash_transfer';
  const selectedWarehouse = me.warehouse_id || draft.warehouse_id || viewing || (manyWarehouses ? '' : me.warehouses[0]?.id || '');
  const warehouseMissing = showWarehouse && !settlesDocument && !selectedWarehouse;
  const showPrice = !returnKind && kind !== 'transfer' && !(kind === 'stock_adjustment' && draft.adjustment === 'decrease');
  const stockFor: Record<string, number> = {};
  // No warehouse chosen yet: the picker shows the total across all warehouses instead of a misleading zero.
  for (const r of stockRows.data || []) if (!selectedWarehouse || r.warehouse_id === selectedWarehouse) stockFor[r.product_id] = (stockFor[r.product_id] || 0) + Number(r.quantity);

  const billable = ['sale', 'quotation'].includes(kind);
  const vatAllowed = billable && me.company.vat_registered;
  const vatOn = vatAllowed && (draft.vat_on ?? draft.lines.some(l => Number(l.tax_rate) === VAT_RATE));
  // Invoice maths lives in features/bills/invoiceMath.ts (tested); this only words its discount errors.
  const calc = invoiceTotals(draft.lines, { billable, vatOn, pricesIncludeVat: draft.prices_include_vat, billDiscount: draft.bill_discount, billDiscountMode: draft.bill_discount_mode });
  const discountError = (e?: DiscountError) => e === 'pct-over-100' ? t("Discount can't be more than 100%", 'छुट १००% भन्दा बढी हुन सक्दैन')
    : e === 'over-line' ? t("Discount can't be more than the line amount", 'छुट लाइनको रकमभन्दा बढी हुन सक्दैन')
    : e === 'over-bill' ? t("Bill discount can't be more than the bill", 'बिल छुट बिलभन्दा बढी हुन सक्दैन') : undefined;
  const estimate = draft.lines.reduce((s, x) => s + Number(x.quantity || 0) * Number(x.unit_price || 0) - Number(x.discount || 0), 0);
  const stripTotal = billable ? calc.total : showAmount ? Number(draft.amount || 0) : journal ? draft.entries.reduce((s, x) => s + Number(x.debit || 0), 0) : estimate;
  // New bills can wait offline. Edits, quote conversions and job tracking need the server's answer first.
  const canQueue = !editId && !quoteId && !advanceId && !draft.job_track;
  const queueing = !online && canQueue;
  // Offline, prices and stock are the copy saved on the phone: say how old it is, and warn past 12 hours.
  const now = useMinuteClock();
  const loadedAt = products.dataUpdatedAt || 0;
  const loadedAge = loadedAt ? now - loadedAt : Infinity;
  const loadedWhen = loadedAt ? (() => { const d = new Date(loadedAt); const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'am' : 'pm'}`;
    return loadedAge < 20 * 3600_000 && d.getDate() === new Date().getDate() ? t(`today at ${clock}`, `आज ${clock}`) : t(`${Math.max(1, Math.round(loadedAge / 86_400_000))} day(s) ago`, `${Math.max(1, Math.round(loadedAge / 86_400_000))} दिन अघि`); })() : '';

  function toggleVat(on: boolean) { setDraft(d => ({ ...d, vat_on: on, prices_include_vat: on ? d.prices_include_vat : false, lines: d.lines.map(l => ({ ...l, tax_rate: on ? '13' : '0' })) })); }

  function addProduct(p: Product, at: number | 'new') {
    const existing = draft.lines.findIndex((l, j) => j !== at && l.product_id === p.id);
    if (existing >= 0) {
      setDraft(d => ({ ...d, lines: d.lines.map((l, j) => j === existing ? { ...l, quantity: String(Number(l.quantity || 0) + 1) } : l).filter((l, j) => !(j === at && !l.product_id)) }));
      setNotice(t(`${p.name} was already on the bill; its quantity went up by one.`, `${p.name} पहिल्यै थियो; परिमाण एकले बढ्यो।`));
      return;
    }
    setNotice('');
    const base: Partial<Line> = { product_id: p.id, unit_price: billable ? String(p.sale_price || '0') : '0', sizes: undefined, price_manual: false };
    if (at === 'new') setDraft(d => ({ ...d, lines: [...d.lines, priced({ ...blankLine(), tax_rate: vatOn ? '13' : '0', ...base })] }));
    else updateLine(at, base);
  }

  const missing = (() => {
    if (showContact && !draft.contact_id) return customer ? t('Choose the customer.', 'ग्राहक छान्नुहोस्।') : t('Choose the supplier.', 'आपूर्तिकर्ता छान्नुहोस्।');
    if (warehouseMissing) return t('Choose the warehouse.', 'गोदाम छान्नुहोस्।');
    if (referenceKind && kind !== 'journal' && !draft.reference_id && kind !== 'purchase_bill') return t('Choose the original document.', 'मूल कागजात छान्नुहोस्।');
    if (kind === 'purchase_bill' && !draft.reference_id) return t('Choose the goods receipt this bill is for.', 'यो बिल कुन सामान प्राप्तिको हो छान्नुहोस्।');
    if (['transfer', 'cash_transfer'].includes(kind) && !draft.destination_id) return t('Choose where it goes.', 'कहाँ जाने छान्नुहोस्।');
    if (showLines && !draft.lines.some(l => l.product_id)) return t('Add at least one product.', 'कम्तीमा एउटा वस्तु थप्नुहोस्।');
    if (showLines && draft.lines.some(l => !l.product_id)) return t('Choose a product for every line, or remove the empty one.', 'हरेक लाइनमा वस्तु छान्नुहोस् वा खाली हटाउनुहोस्।');
    if (showLines && draft.lines.some(l => !areaLine(l) && !(Number(l.quantity) > 0))) return t('Every quantity must be more than zero.', 'हरेक परिमाण शून्यभन्दा बढी हुनुपर्छ।');
    if (showAmount && !(Number(draft.amount) > 0)) return t('Enter the amount.', 'रकम लेख्नुहोस्।');
    if (journal && Math.abs(draft.entries.reduce((s, x) => s + Number(x.debit || 0) - Number(x.credit || 0), 0)) > 0.001) return t('Debits and credits must be equal.', 'डेबिट र क्रेडिट बराबर हुनुपर्छ।');
    return '';
  })();

  async function save(postAfter: boolean) {
    setTried(true); setError(null);
    if (missing) return;
    if (kind === 'cash_transfer' && draft.destination_id === selectedWarehouse && draft.from_account === draft.to_account) { setError(new Error(t('Choose where the money goes: a different cash or bank account, or another warehouse.', 'रकम कहाँ जाने छान्नुहोस्: फरक नगद वा बैंक खाता, वा अर्को गोदाम।'))); return; }
    const unsized = showLines ? draft.lines.findIndex(x => areaLine(x) && !completeSizes(ruleOf(productOf(x)), x.sizes).length) : -1;
    if (unsized >= 0) { setError(new Error(t(`Enter at least one size for item ${unsized + 1}: width, height and copies.`, `वस्तु ${unsized + 1} को कम्तीमा एउटा नाप लेख्नुहोस्।`))); return; }
    setBusy(postAfter ? 'post' : 'save');
    try {
      const payload = {
        kind, date: draft.date, due_date: draft.due_date || null, contact_id: showContact ? draft.contact_id : null,
        warehouse_id: (settlesPayment && !refund) ? null : selectedWarehouse || null,
        destination_id: ['transfer', 'cash_transfer'].includes(kind) ? draft.destination_id : null,
        ...(kind === 'cash_transfer' ? { from_account: draft.from_account, to_account: draft.to_account } : {}),
        reference_id: referenceKind ? draft.reference_id || null : (['sale', 'receipt'].includes(kind) && draft.reference_id ? draft.reference_id : null),
        notes: draft.notes, amount: showAmount ? draft.amount : '0', account: draft.account, expense_account: draft.expense_account,
        cash_sale: kind === 'sale' && draft.cash_sale, prices_include_vat: vatOn && !!draft.prices_include_vat, refund,
        vat_bill_number: kind === 'sale' && vatOn ? (draft.vat_bill_number || '').trim() : '', adjustment: draft.adjustment,
        lines: showLines ? draft.lines.map(({ sizes, price_manual: _m, discount_mode: _dm, discount_pct: _dp, ...x }, i) => {
          const sized = areaLine(x) ? { sizes: completeSizes(ruleOf(productOf(x)), sizes) } : {};
          return billable ? { ...x, ...sized, discount: String(calc.discounts[i]), tax_rate: String(calc.rates[i]) } : { ...x, ...sized };
        }) : [],
        entries: journal ? draft.entries : [],
        allocations: ['receipt', 'payment'].includes(kind) && !refund && draft.allocation_id && Number(draft.allocation_amount) > 0 ? [{ document_id: draft.allocation_id, amount: draft.allocation_amount }] : [],
      };
      // Offline: keep the bill on the phone and send it when the connection returns (lib/outbox.ts).
      if (!online && canQueue) {
        const who = (contacts.data || []).find(c => c.id === draft.contact_id)?.name;
        const what = kind === 'sale' ? t('Sale', 'बिक्री') : t(...kindLabel[kind]);
        const label = who ? t(`${what} to ${who}`, `${who} लाई ${what}`) : what;
        await outbox.add({ id: idempotencyKey(), kind, payload, post: postAfter, key: idempotencyKey(), label, total: stripTotal, created_at: new Date().toISOString() });
        await setJSON(key, null);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        router.replace('/outbox');
        return;
      }
      const saved = editId
        ? await api<Doc>(`/documents/${editId}`, { method: 'PATCH', body: JSON.stringify(payload), headers: { 'If-Match': String(editing.data?.version) } })
        : await send<Doc>('/documents', payload);
      if (!editId && quoteId && source.data?.job_status) {
        await send(`/documents/${saved.id}/job`, { status: source.data.job_status, delivery_date: source.data.delivery_date || null }, undefined, 'PUT').catch(() => undefined);
        await send(`/documents/${quoteId}/job`, { status: null }, undefined, 'PUT').catch(() => undefined);
      } else if (!editId && draft.job_track && billable) {
        await send(`/documents/${saved.id}/job`, { status: 'received', delivery_date: draft.job_date || null }, undefined, 'PUT').catch(() => undefined);
      }
      await setJSON(key, null);
      if (postAfter) {
        try { await send<Doc>(`/documents/${saved.id}/post`, undefined, { 'Idempotency-Key': idempotencyKey() }); }
        catch (e) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined); refreshCompany(cache, me.tenant_id); router.replace({ pathname: '/documents/[id]', params: { id: saved.id, failed: (e as Error).message } }); return; }
      }
      // Haptics back up the screen change, never replace it (expo-animation skill).
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      refreshCompany(cache, me.tenant_id);
      router.replace({ pathname: '/documents/[id]', params: { id: saved.id, ...(postAfter ? { done: '1' } : {}) } });
    } catch (e) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined); setError(e); setBusy(''); }
  }

  function discard() {
    Alert.alert(t('Discard this draft?', 'यो मस्यौदा हटाउने?'), t('What you typed on this phone will be removed. Nothing is in your books yet.', 'यस फोनमा लेखिएको हटिन्छ। खातामा केही परेको छैन।'), [
      { text: t('Keep writing', 'लेख्न जारी राख्नुहोस्'), style: 'cancel' },
      { text: t('Discard', 'हटाउनुहोस्'), style: 'destructive', onPress: async () => { await setJSON(key, null); router.back(); } },
    ]);
  }

  if (!kindLabel[kind]) return <><Header title={t('Unknown transaction', 'अज्ञात कारोबार')}/><Screen><Empty title={t('This kind of entry doesn’t exist.', 'यस्तो कारोबार छैन।')}/></Screen></>;
  if (!(me.document_kinds as string[]).includes(kind)) return <><Header title={t(...kindLabel[kind])}/><Screen><Empty title={t('Your role can’t record this.', 'तपाईंको भूमिकाले यो लेख्न मिल्दैन।')} description={t('Ask your company Owner if you need it.', 'चाहिएमा कम्पनी मालिकलाई सोध्नुहोस्।')}/></Screen></>;

  const title = kind === 'cash_transfer' ? t('Move money between warehouses', 'गोदामबीच रकम सार्नुहोस्') : refund ? (kind === 'payment' ? t('Refund to customer', 'ग्राहकलाई फिर्ता') : t('Refund from supplier', 'आपूर्तिकर्ताबाट फिर्ता'))
    : kind === 'sale' && !editId ? t('New sale', 'नयाँ बिक्री') : kind === 'receipt' && !editId ? t('Payment received', 'रकम प्राप्त') : `${editId ? t('Edit', 'सम्पादन') : t('New', 'नयाँ')} ${t(...kindLabel[kind]).toLowerCase()}`;
  const loading = (showContact && contacts.isPending) || (showLines && products.isPending) || (showWarehouse && warehouses.isPending) || (!!editId && editing.isPending);
  const warehouseOptions = (warehouses.data || []).map(w => ({ value: w.id, label: w.name, detail: w.branch || undefined }));
  const paidBy = !draft.cash_sale ? 'later' : draft.account === '1010' ? 'qr' : 'cash';
  const canPost = me.role !== 'Viewer';

  return <>
    <Header title={title} subtitle={t('Kept on this phone until you save', 'सुरक्षित नगरेसम्म यस फोनमा राखिन्छ')} actions={!editId ? <IconButton label={t('Discard draft', 'मस्यौदा हटाउनुहोस्')} onPress={discard}><Trash2 size={20} color={colors.muted}/></IconButton> : undefined}/>
    <Screen keyboard footer={
      <BillStrip label={billable || showLines ? (busy ? t('Saving…', 'सुरक्षित हुँदैछ…') : t('Bill total', 'बिलको जम्मा')) : t('Amount', 'रकम')} total={stripTotal}
        detail={billable && calc.vat > 0 ? t(`incl. VAT ${npr(calc.vat)}`, `VAT ${npr(calc.vat)} सहित`) : showLines && !billable && showPrice ? t('Estimate; final on posting', 'अनुमान; प्रविष्ट गर्दा अन्तिम') : undefined}>
        <Button style={{ flex: 1 }} variant="outlineLight" title={editId ? t('Save changes', 'परिवर्तन राख्नुहोस्') : t('Save draft', 'मस्यौदा राख्नुहोस्')} busy={busy === 'save'} disabled={!!busy || (!online && !canQueue) || loading || calc.invalid} onPress={() => save(false)}/>
        {canPost && !editId && kind !== 'quotation' && kind !== 'purchase_order' && <Button style={{ flex: 1.3 }} variant="light" title={queueing ? t('Post when online', 'जडान भएपछि प्रविष्ट') : kind === 'sale' ? t('Post sale', 'बिक्री प्रविष्ट') : t('Save and post', 'राखेर प्रविष्ट')} busy={busy === 'post'} disabled={!!busy || (!online && !canQueue) || loading || calc.invalid} onPress={() => save(true)}/>}
      </BillStrip>}>

      {refund && <Notice>{kind === 'payment' ? t('Money you are giving back to this customer for returned goods. It clears what you owe them; it is not set against an invoice.', 'फिर्ता गरिएको सामानबापत ग्राहकलाई फिर्ता दिएको रकम।') : t('Money this supplier is paying back for goods you returned. It clears what they owe you.', 'फिर्ता गरिएको सामानबापत आपूर्तिकर्ताले फिर्ता दिएको रकम।')}</Notice>}
      {source.data && !!quoteId && <Notice tone="success">{t(`Converting ${source.data.number || 'quotation'}: customer, items, prices and job details were copied. Check them, then save.`, `${source.data.number || 'मूल्य प्रस्ताव'} बीजकमा बदल्दै: ग्राहक, वस्तु र मूल्य सारियो।`)}{Number(source.data.advance_paid) > 0 ? t(` Advance of ${npr(source.data.advance_paid)} is applied when you post.`, ` ${npr(source.data.advance_paid)} अग्रिम प्रविष्ट गर्दा मिलाइन्छ।`) : ''}</Notice>}
      {source.data && !!repeatId && <Notice tone="success">{t(`Repeating ${source.data.number || 'a sale'} at today's prices.`, `${source.data.number || 'बिक्री'} आजको मूल्यमा दोहोर्‍याउँदै।`)}{draft.repeat_changed ? t(` ${draft.repeat_changed === 1 ? '1 price has' : `${draft.repeat_changed} prices have`} changed since then; check the lines before you save.`, ` त्यसपछि ${draft.repeat_changed} वटा मूल्य बदलिएको छ; सुरक्षित गर्नुअघि जाँच्नुहोस्।`) : ''}</Notice>}
      {source.data && !!advanceId && <Notice tone="success">{t(`Advance payment for ${source.data.number || 'quotation'} (total ${npr(source.data.total)}). It is applied to the invoice automatically.`, `${source.data.number || ''} को अग्रिम भुक्तानी। बीजक बनेपछि आफैं मिलाइन्छ।`)}</Notice>}

      {/* Item bills lead with who and what; date, due date and warehouse are details, so they come last. */}
      {showLines ? <Card>
        {showContact && <ContactPicker label={customer ? t('Customer', 'ग्राहक') : t('Supplier', 'आपूर्तिकर्ता')} customer={customer} contacts={filteredContacts} value={draft.contact_id}
          walkIn={['sale', 'quotation'].includes(kind) && !editId && !referenceId && !quoteId && !prefillContact && contacts.isSuccess}
          onChange={id => setDraft(d => ({ ...d, contact_id: id, allocation_id: '', ...(['receipt', 'payment'].includes(kind) && d.allocation_id ? { warehouse_id: '' } : {}) }))}/>}
        {tried && showContact && !draft.contact_id && <Txt size="small" color={colors.error}>{customer ? t('Choose the customer.', 'ग्राहक छान्नुहोस्।') : t('Choose the supplier.', 'आपूर्तिकर्ता छान्नुहोस्।')}</Txt>}

        {kind === 'sale' && <Segmented<'cash' | 'qr' | 'later'> label={t('Paid by', 'भुक्तानी')} value={paidBy}
          onChange={v => setDraft(d => ({ ...d, cash_sale: v !== 'later', ...(v !== 'later' ? { account: v === 'qr' ? '1010' : '1000' } : {}) }))}
          options={[{ value: 'cash', label: t('Cash', 'नगद') }, { value: 'qr', label: t('QR or cheque', 'QR वा चेक') }, { value: 'later', label: t('Not paid yet', 'उधारो') }]}/>}

      </Card> : <Card>
        {showContact && <ContactPicker label={customer ? t('Customer', 'ग्राहक') : t('Supplier', 'आपूर्तिकर्ता')} customer={customer} contacts={filteredContacts} value={draft.contact_id}
          walkIn={['sale', 'quotation'].includes(kind) && !editId && !referenceId && !quoteId && !prefillContact && contacts.isSuccess}
          onChange={id => setDraft(d => ({ ...d, contact_id: id, allocation_id: '', ...(['receipt', 'payment'].includes(kind) && d.allocation_id ? { warehouse_id: '' } : {}) }))}/>}
        {tried && showContact && !draft.contact_id && <Txt size="small" color={colors.error}>{customer ? t('Choose the customer.', 'ग्राहक छान्नुहोस्।') : t('Choose the supplier.', 'आपूर्तिकर्ता छान्नुहोस्।')}</Txt>}

        {kind === 'sale' && <Segmented<'cash' | 'qr' | 'later'> label={t('Paid by', 'भुक्तानी')} value={paidBy}
          onChange={v => setDraft(d => ({ ...d, cash_sale: v !== 'later', ...(v !== 'later' ? { account: v === 'qr' ? '1010' : '1000' } : {}) }))}
          options={[{ value: 'cash', label: t('Cash', 'नगद') }, { value: 'qr', label: t('QR or cheque', 'QR वा चेक') }, { value: 'later', label: t('Not paid yet', 'उधारो') }]}/>}

        <DateField label={t('Date', 'मिति')} value={draft.date} onChange={v => set('date', v)} max={me.today}/>
        {(kind === 'purchase_bill' || (kind === 'sale' && paidBy === 'later')) && <DueTerms date={draft.date} value={draft.due_date} onChange={v => set('due_date', v)} creditDays={contacts.data?.find(c => c.id === draft.contact_id)?.credit_days || undefined}/>}

        {showWarehouse && (manyWarehouses || kind === 'cash_transfer') && <Select label={['transfer', 'cash_transfer'].includes(kind) ? t('From warehouse', 'पठाउने गोदाम') : t('Warehouse', 'गोदाम')} value={selectedWarehouse} options={warehouseOptions}
          onChange={v => set('warehouse_id', v)} disabled={!!me.warehouse_id || settlesDocument} placeholder={t('Choose a warehouse', 'गोदाम छान्नुहोस्')}
          error={tried && warehouseMissing ? t('Choose the warehouse.', 'गोदाम छान्नुहोस्।') : undefined}
          hint={settlesDocument ? t('Taken from the document this settles.', 'यो मिलान गरिएको कागजातबाट लिइएको।') : undefined}/>}
        {kind === 'transfer' && <Select label={t('To warehouse', 'प्राप्त गर्ने गोदाम')} value={draft.destination_id} options={warehouseOptions.filter(w => w.value !== selectedWarehouse)} onChange={v => set('destination_id', v)} placeholder={t('Choose a different warehouse', 'अर्को गोदाम छान्नुहोस्')} error={tried && !draft.destination_id ? t('Choose where the goods go.', 'सामान कहाँ जाने छान्नुहोस्।') : undefined}/>}
        {kind === 'cash_transfer' && <>
          <Segmented<Acct> label={t('From account', 'पठाउने खाता')} value={draft.from_account} onChange={v => set('from_account', v)} options={[{ value: '1000', label: t('Cash in hand', 'हातमा नगद') }, { value: '1010', label: t('Bank account', 'बैंक खाता') }]}/>
          <Select label={t('To warehouse', 'प्राप्त गर्ने गोदाम')} value={draft.destination_id} options={warehouseOptions} onChange={v => set('destination_id', v)} placeholder={t('Choose a warehouse', 'गोदाम छान्नुहोस्')} error={tried && !draft.destination_id ? t('Choose where the money goes.', 'रकम कहाँ जाने छान्नुहोस्।') : undefined}/>
          <Segmented<Acct> label={t('To account', 'प्राप्त गर्ने खाता')} value={draft.to_account} onChange={v => set('to_account', v)} options={[{ value: '1000', label: t('Cash in hand', 'हातमा नगद') }, { value: '1010', label: t('Bank account', 'बैंक खाता') }]}/>
        </>}

        {referenceKind && <Select label={kind === 'journal' ? t('Reverse a journal (optional)', 'जर्नल उल्टाउने (ऐच्छिक)') : t('Original document', 'मूल कागजात')} value={draft.reference_id} searchable
          options={[...(kind === 'journal' ? [{ value: '', label: t('None', 'छैन') }] : []), ...(docs.data || []).filter(x => x.kind === referenceKind && x.status === 'posted' && (!draft.contact_id || x.contact_id === draft.contact_id)).map(x => ({ value: x.id, label: x.number || x.id, detail: [x.contact_name, npr(x.total)].filter(Boolean).join('   ') }))]}
          onChange={id => { const doc = docs.data?.find(x => x.id === id); if (doc) applyReference(doc); else set('reference_id', ''); }}
          placeholder={t('Choose the posted original', 'प्रविष्ट मूल कागजात छान्नुहोस्')}
          hint={kind === 'purchase_bill' ? t('The bill settles the whole goods receipt; stock isn’t added twice.', 'बिलले पूरा सामान प्राप्ति मिलाउँछ; मौज्दात दोहोरिँदैन।') : returnKind ? t('Returns use the original price. Sales returns restore the original cost.', 'फिर्तामा मूल मूल्य प्रयोग हुन्छ।') : undefined}/>}

        {showAmount && <Field label={t('Amount', 'रकम')} prefix="Rs." value={draft.amount} onChangeText={v => set('amount', v.replace(',', '.'))} keyboardType="decimal-pad" error={tried && !(Number(draft.amount) > 0) ? t('Enter the amount.', 'रकम लेख्नुहोस्।') : undefined} selectTextOnFocus/>}
        {showAmount && kind !== 'cash_transfer' && <Segmented<Acct> label={kind === 'receipt' ? t('Paid with', 'भुक्तानी माध्यम') : t('Paid from', 'भुक्तानी स्रोत')} value={draft.account} onChange={v => set('account', v)} options={[{ value: '1000', label: t('Cash', 'नगद') }, { value: '1010', label: t('QR, bank or cheque', 'QR, बैंक वा चेक') }]}/>}
        {kind === 'expense' && <Select label={t('What was it for?', 'कुन खर्च?')} value={draft.expense_account} onChange={v => set('expense_account', v as Draft['expense_account'])}
          options={[{ value: '6000', label: t('Operating expenses', 'सञ्चालन खर्च'), detail: t('Tea, stationery, repairs, wages', 'चिया, स्टेशनरी, मर्मत, ज्याला') }, { value: '6100', label: t('Rent and utilities', 'भाडा र उपयोगिता') }, { value: '6200', label: t('Transport and delivery', 'ढुवानी') }]}/>}
        {kind === 'stock_adjustment' && <Segmented<'increase' | 'decrease'> label={t('Adjustment', 'समायोजन')} value={draft.adjustment} onChange={v => set('adjustment', v)} options={[{ value: 'increase', label: t('Add to stock', 'मौज्दात बढाउने') }, { value: 'decrease', label: t('Take out of stock', 'मौज्दात घटाउने') }]}/>}
      </Card>}

      {showLines && <View style={{ gap: space.md }}>
        <SectionTitle title={t('Items', 'वस्तुहरू')}/>
        {!!notice && <Notice tone="success">{notice}</Notice>}
        {!draft.lines.length && <Pressable accessibilityRole="button" onPress={() => setPicker('new')} style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: tried ? colors.error : colors.rule2, borderRadius: 18, padding: space.xl, alignItems: 'center', gap: space.xs }}>
          <Plus size={26} color={colors.link}/>
          <Txt weight="bold" color={colors.link}>{t('Add the first item', 'पहिलो वस्तु थप्नुहोस्')}</Txt>
          <Txt size="small" color={colors.muted} center>{t('Search by name or code. New products can be added from the search.', 'नाम वा कोडले खोज्नुहोस्। खोजबाटै नयाँ वस्तु थप्न सकिन्छ।')}</Txt>
        </Pressable>}
        {draft.lines.map((item, i) => <LineCard key={i} index={i} item={item} product={productOf(item)} kind={kind} billable={billable} vatOn={vatOn} showPrice={showPrice}
          discountRs={billable ? calc.own[i] ?? 0 : Number(item.discount || 0)} error={discountError(calc.lineErrors[i])} stockHere={item.product_id && selectedWarehouse ? stockFor[item.product_id] ?? 0 : undefined}
          onChange={v => updateLine(i, v)} onRemove={() => set('lines', draft.lines.filter((_, j) => j !== i))} onPickProduct={() => setPicker(i)} canRemove={draft.lines.length > 1}/>)}
        {draft.lines.length > 0 && <Button variant="quiet" icon={<Plus size={18} color={colors.ink}/>} title={t('Add another item', 'अर्को वस्तु थप्नुहोस्')} onPress={() => setPicker('new')}/>}
      </View>}

      {billable && draft.lines.length > 0 && <Card>
        <SectionTitle title={t('Bill', 'बिल')}/>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Field label={t('Discount on the whole bill', 'पूरा बिलमा छुट')} value={draft.bill_discount || ''} placeholder="0" onChangeText={v => set('bill_discount', v.replace(',', '.'))} keyboardType="decimal-pad"
            error={discountError(calc.billError)} hint={draft.bill_discount_mode === 'pct' && calc.billRs > 0 ? `= ${npr(calc.billRs)}` : t('Shared across the items by value', 'वस्तुको मूल्य अनुसार बाँडिन्छ')}/></View>
          <View style={{ width: 110, paddingTop: 22 }}><Segmented<'rs' | 'pct'> value={draft.bill_discount_mode || 'rs'} onChange={m => set('bill_discount_mode', m)} options={[{ value: 'pct', label: '%' }, { value: 'rs', label: 'Rs' }]}/></View>
        </View>
        {vatAllowed && <>
          <SwitchRow label={t('Add 13% VAT', '१३% VAT थप्नुहोस्')} value={vatOn} onChange={toggleVat}/>
          {vatOn && <SwitchRow label={t('Prices include VAT', 'मूल्यमा VAT समावेश छ')} value={!!draft.prices_include_vat} onChange={v => set('prices_include_vat', v)}/>}
          {vatOn && kind === 'sale' && <Field label={t('Physical VAT bill no. (optional)', 'भौतिक VAT बिल नं. (ऐच्छिक)')} value={draft.vat_bill_number || ''} onChangeText={v => set('vat_bill_number', v)} maxLength={40}/>}
        </>}
        <View style={{ gap: 4, marginTop: space.sm }}>
          <Line2 label={t('Subtotal', 'उप-जम्मा')} value={npr(calc.subtotal)}/>
          {calc.discount > 0 && <Line2 label={t('Discount', 'छुट')} value={`− ${npr(calc.discount)}`}/>}
          {vatOn && <Line2 label={t('Taxable amount', 'करयोग्य रकम')} value={npr(calc.taxable)}/>}
          {vatOn && <Line2 label={t('VAT 13%', 'VAT १३%')} value={`+ ${npr(calc.vat)}`}/>}
        </View>
        {!editId && <>
          <SwitchRow label={t('Track as a job', 'कामको रूपमा ट्र्याक गर्नुहोस्')} hint={t('Design, printing, delivery: shows on the Jobs board.', 'डिजाइन, छपाइ, डेलिभरी: कामको बोर्डमा देखिन्छ।')} value={!!draft.job_track} onChange={v => set('job_track', v)}/>
          {draft.job_track && <DateField label={t('Promised delivery', 'दिने मिति')} value={draft.job_date || ''} onChange={v => set('job_date', v)} min={draft.date} optional quick={false}/>}
        </>}
      </Card>}

      {showLines && <Card>
        <SectionTitle title={t('Details', 'विवरण')}/>
        <DateField label={t('Date', 'मिति')} value={draft.date} onChange={v => set('date', v)} max={me.today}/>
        {(kind === 'purchase_bill' || (kind === 'sale' && paidBy === 'later')) && <DueTerms date={draft.date} value={draft.due_date} onChange={v => set('due_date', v)} creditDays={contacts.data?.find(c => c.id === draft.contact_id)?.credit_days || undefined}/>}

        {showWarehouse && (manyWarehouses || kind === 'cash_transfer') && <Select label={['transfer', 'cash_transfer'].includes(kind) ? t('From warehouse', 'पठाउने गोदाम') : t('Warehouse', 'गोदाम')} value={selectedWarehouse} options={warehouseOptions}
          onChange={v => set('warehouse_id', v)} disabled={!!me.warehouse_id || settlesDocument} placeholder={t('Choose a warehouse', 'गोदाम छान्नुहोस्')}
          error={tried && warehouseMissing ? t('Choose the warehouse.', 'गोदाम छान्नुहोस्।') : undefined}
          hint={settlesDocument ? t('Taken from the document this settles.', 'यो मिलान गरिएको कागजातबाट लिइएको।') : undefined}/>}
        {kind === 'transfer' && <Select label={t('To warehouse', 'प्राप्त गर्ने गोदाम')} value={draft.destination_id} options={warehouseOptions.filter(w => w.value !== selectedWarehouse)} onChange={v => set('destination_id', v)} placeholder={t('Choose a different warehouse', 'अर्को गोदाम छान्नुहोस्')} error={tried && !draft.destination_id ? t('Choose where the goods go.', 'सामान कहाँ जाने छान्नुहोस्।') : undefined}/>}
        {kind === 'cash_transfer' && <>
          <Segmented<Acct> label={t('From account', 'पठाउने खाता')} value={draft.from_account} onChange={v => set('from_account', v)} options={[{ value: '1000', label: t('Cash in hand', 'हातमा नगद') }, { value: '1010', label: t('Bank account', 'बैंक खाता') }]}/>
          <Select label={t('To warehouse', 'प्राप्त गर्ने गोदाम')} value={draft.destination_id} options={warehouseOptions} onChange={v => set('destination_id', v)} placeholder={t('Choose a warehouse', 'गोदाम छान्नुहोस्')} error={tried && !draft.destination_id ? t('Choose where the money goes.', 'रकम कहाँ जाने छान्नुहोस्।') : undefined}/>
          <Segmented<Acct> label={t('To account', 'प्राप्त गर्ने खाता')} value={draft.to_account} onChange={v => set('to_account', v)} options={[{ value: '1000', label: t('Cash in hand', 'हातमा नगद') }, { value: '1010', label: t('Bank account', 'बैंक खाता') }]}/>
        </>}

        {referenceKind && <Select label={kind === 'journal' ? t('Reverse a journal (optional)', 'जर्नल उल्टाउने (ऐच्छिक)') : t('Original document', 'मूल कागजात')} value={draft.reference_id} searchable
          options={[...(kind === 'journal' ? [{ value: '', label: t('None', 'छैन') }] : []), ...(docs.data || []).filter(x => x.kind === referenceKind && x.status === 'posted' && (!draft.contact_id || x.contact_id === draft.contact_id)).map(x => ({ value: x.id, label: x.number || x.id, detail: [x.contact_name, npr(x.total)].filter(Boolean).join('   ') }))]}
          onChange={id => { const doc = docs.data?.find(x => x.id === id); if (doc) applyReference(doc); else set('reference_id', ''); }}
          placeholder={t('Choose the posted original', 'प्रविष्ट मूल कागजात छान्नुहोस्')}
          hint={kind === 'purchase_bill' ? t('The bill settles the whole goods receipt; stock isn’t added twice.', 'बिलले पूरा सामान प्राप्ति मिलाउँछ; मौज्दात दोहोरिँदैन।') : returnKind ? t('Returns use the original price. Sales returns restore the original cost.', 'फिर्तामा मूल मूल्य प्रयोग हुन्छ।') : undefined}/>}

        {showAmount && <Field label={t('Amount', 'रकम')} prefix="Rs." value={draft.amount} onChangeText={v => set('amount', v.replace(',', '.'))} keyboardType="decimal-pad" error={tried && !(Number(draft.amount) > 0) ? t('Enter the amount.', 'रकम लेख्नुहोस्।') : undefined} selectTextOnFocus/>}
        {showAmount && kind !== 'cash_transfer' && <Segmented<Acct> label={kind === 'receipt' ? t('Paid with', 'भुक्तानी माध्यम') : t('Paid from', 'भुक्तानी स्रोत')} value={draft.account} onChange={v => set('account', v)} options={[{ value: '1000', label: t('Cash', 'नगद') }, { value: '1010', label: t('QR, bank or cheque', 'QR, बैंक वा चेक') }]}/>}
        {kind === 'expense' && <Select label={t('What was it for?', 'कुन खर्च?')} value={draft.expense_account} onChange={v => set('expense_account', v as Draft['expense_account'])}
          options={[{ value: '6000', label: t('Operating expenses', 'सञ्चालन खर्च'), detail: t('Tea, stationery, repairs, wages', 'चिया, स्टेशनरी, मर्मत, ज्याला') }, { value: '6100', label: t('Rent and utilities', 'भाडा र उपयोगिता') }, { value: '6200', label: t('Transport and delivery', 'ढुवानी') }]}/>}
        {kind === 'stock_adjustment' && <Segmented<'increase' | 'decrease'> label={t('Adjustment', 'समायोजन')} value={draft.adjustment} onChange={v => set('adjustment', v)} options={[{ value: 'increase', label: t('Add to stock', 'मौज्दात बढाउने') }, { value: 'decrease', label: t('Take out of stock', 'मौज्दात घटाउने') }]}/>}
      </Card>}

      {journal && <Card>
        <SectionTitle title={t('Journal lines', 'जर्नल लाइन')} action={t('Add line', 'लाइन थप्नुहोस्')} onAction={() => set('entries', [...draft.entries, entry()])}/>
        {draft.entries.map((x, i) => <View key={i} style={{ gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
          <Select label={t(`Account ${i + 1}`, `खाता ${i + 1}`)} value={x.account} searchable options={(accounts.data || []).filter(a => a.code !== '1200').map(a => ({ value: a.code, label: `${a.code} ${a.name}` }))} onChange={v => set('entries', draft.entries.map((e, j) => j === i ? { ...e, account: v } : e))}/>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}><Field label={t('Debit', 'डेबिट')} value={x.debit} keyboardType="decimal-pad" selectTextOnFocus onChangeText={v => set('entries', draft.entries.map((e, j) => j === i ? { ...e, debit: v } : e))}/></View>
            <View style={{ flex: 1 }}><Field label={t('Credit', 'क्रेडिट')} value={x.credit} keyboardType="decimal-pad" selectTextOnFocus onChangeText={v => set('entries', draft.entries.map((e, j) => j === i ? { ...e, credit: v } : e))}/></View>
          </View>
          {['1100', '2000'].includes(x.account) && <Select label={t('Contact', 'सम्पर्क')} value={x.contact_id || ''} searchable options={(contacts.data || []).map(c => ({ value: c.id, label: c.name }))} onChange={v => set('entries', draft.entries.map((e, j) => j === i ? { ...e, contact_id: v } : e))}/>}
          {draft.entries.length > 2 && <Button small variant="ghost" title={t('Remove this line', 'यो लाइन हटाउनुहोस्')} onPress={() => set('entries', draft.entries.filter((_, j) => j !== i))}/>}
        </View>)}
        <Line2 label={t('Debits / credits', 'डेबिट / क्रेडिट')} value={`${npr(draft.entries.reduce((s, x) => s + Number(x.debit || 0), 0))} / ${npr(draft.entries.reduce((s, x) => s + Number(x.credit || 0), 0))}`}/>
      </Card>}

      {['receipt', 'payment'].includes(kind) && !refund && <Card>
        <SectionTitle title={kind === 'receipt' ? t('Which invoice is this for?', 'कुन बीजकको हो?') : t('Which bill is this for?', 'कुन बिलको हो?')}/>
        <Select label={t('Invoice to settle (optional)', 'मिलान गर्ने बीजक (ऐच्छिक)')} value={draft.allocation_id}
          options={[{ value: '', label: t('Keep as advance (not against an invoice)', 'अग्रिमका रूपमा राख्नुहोस्') }, ...(docs.data || []).filter(x => x.status === 'posted' && x.contact_id === draft.contact_id && x.kind === (kind === 'receipt' ? 'sale' : 'purchase_bill') && Number(x.outstanding) > 0).map(x => ({ value: x.id, label: x.number || x.id, detail: t(`${npr(x.outstanding)} due`, `${npr(x.outstanding)} बाँकी`) }))]}
          onChange={id => { const doc = docs.data?.find(d => d.id === id); setDraft(d => ({ ...d, allocation_id: id, ...(doc ? { allocation_amount: String(Math.min(Number(doc.outstanding), Number(d.amount || doc.outstanding))), amount: d.amount || doc.outstanding, warehouse_id: doc.warehouse_id || d.warehouse_id } : { warehouse_id: '' }) })); }}
          hint={!draft.contact_id ? t('Choose the contact first.', 'पहिले सम्पर्क छान्नुहोस्।') : t('Anything not set against an invoice stays as an advance.', 'मिलान नभएको रकम अग्रिममा रहन्छ।')}/>
        {!!draft.allocation_id && <Field label={t('Amount against this invoice', 'यस बीजकमा मिलाउने रकम')} prefix="Rs." value={draft.allocation_amount} onChangeText={v => set('allocation_amount', v)} keyboardType="decimal-pad"/>}
      </Card>}

      <Card>
        <Field label={t('Notes (optional)', 'टिप्पणी (ऐच्छिक)')} value={draft.notes} onChangeText={v => set('notes', v)} multiline maxLength={2000} style={{ minHeight: 70 }}/>
        <Txt size="small" color={colors.muted}>{t('Internal accounting record. VAT/tax invoice issuing is switched off until it is verified.', 'आन्तरिक लेखा विवरण। प्रमाणीकरण नभएसम्म कर बीजक बन्द छ।')}</Txt>
      </Card>
      {tried && !!missing && <Notice tone="error">{missing}</Notice>}
      <ErrorNotice error={error || contacts.error || products.error || editing.error}/>
      {!online && <Notice tone="warning">{canQueue
        ? t('You’re offline. You can still finish this bill: it waits on this phone and goes to your books, with its bill number, as soon as you’re back online.', 'इन्टरनेट छैन। बिल पूरा गर्न सक्नुहुन्छ: फोनमा बस्छ र जडान भएपछि बिल नम्बरसहित खातामा जान्छ।')
          + (loadedWhen ? ' ' + t(`Prices and stock are as of ${loadedWhen}.`, `मूल्य र मौज्दात ${loadedWhen} को हो।`) : '')
          + (loadedAge > 12 * 3600_000 ? ' ' + t('Check prices before you post; they may have changed since.', 'प्रविष्ट गर्नुअघि मूल्य जाँच्नुहोस्; बदलिएको हुन सक्छ।') : '')
        : t('You’re offline. The draft stays on this phone; save when you’re back online.', 'इन्टरनेट छैन। मस्यौदा फोनमै छ; जडान भएपछि सुरक्षित गर्नुहोस्।')}</Notice>}
    </Screen>
    <ProductSheet visible={picker !== null} onClose={() => setPicker(null)} title={t('Add an item', 'वस्तु थप्नुहोस्')} products={products.data || []} stock={stockFor}
      priced={billable} warehouseId={selectedWarehouse} canCreate={['Owner', 'Accountant', 'Warehouse'].includes(me.role)} onSelect={p => { if (picker !== null) addProduct(p, picker); }}/>
  </>;
}

function Line2({ label, value }: { label: string; value: string }) {
  const { colors } = useApp();
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size="small" color={colors.muted}>{label}</Txt><Txt size="small" numeric weight="semibold">{value}</Txt></View>;
}

/* The time, refreshed each minute: render stays pure, and "prices saved 3 hours ago" keeps up while the screen is open. */
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);
  return now;
}
