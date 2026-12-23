import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, PencilLine, Share2 } from 'lucide-react-native';
import { idempotencyKey, send, type Contact, type Doc } from '../../../lib/api';
import { refreshCompany, useApp, useData } from '../../../lib/session';
import { docState, kindLabel } from '../../../lib/kinds';
import { npr, num } from '../../../lib/format';
import { downloadAndShare, MIME } from '../../../lib/files';
import { Button, Card, DateText, Divider, ErrorNotice, Field, Header, IconButton, Notice, Pair, QueryView, Screen, SectionTitle, Select, Stamp, Txt } from '../../../ui/kit';
import { draftTotal } from '../../../ui/docs';
import { useOnline } from '../../../ui/Offline';
import { RemindButton } from '../../../features/contacts/RemindButton';
import { space } from '../../../ui/theme';
import { PrintReceipt } from '../../../features/bills/PrintReceipt';

/* One transaction: what it says, whether it's in the books, and what can be done next. */
export default function DocumentDetail() {
  const { id, done, failed } = useLocalSearchParams<{ id: string; done?: string; failed?: string }>();
  const { me, t, colors } = useApp();
  const cache = useQueryClient();
  const online = useOnline();
  const query = useData<Doc>(`/documents/${id}`);
  const docs = useData<Doc[]>('/documents');
  const contacts = useData<Contact[]>('/contacts', me.role !== 'Warehouse');
  // One key per attempt to post or reverse, so a retried tap never posts twice.
  const postKey = useRef(idempotencyKey()); const reverseKey = useRef(idempotencyKey());
  const post = useMutation({ mutationFn: () => send<Doc>(`/documents/${id}/post`, undefined, { 'Idempotency-Key': postKey.current }), onSuccess: () => refreshCompany(cache, me.tenant_id) });
  const reverse = useMutation({ mutationFn: () => send<Doc>(`/documents/${id}/reverse`, undefined, { 'Idempotency-Key': reverseKey.current }), onSuccess: d => { refreshCompany(cache, me.tenant_id); router.push(`/documents/${d.id}`); } });
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<unknown>(null);
  const [allocateId, setAllocateId] = useState('');
  const [allocateAmount, setAllocateAmount] = useState('');
  const allocate = useMutation({ mutationFn: () => send(`/payments/${id}/allocate`, { allocations: [{ document_id: allocateId, amount: allocateAmount }] }), onSuccess: () => { setAllocateId(''); refreshCompany(cache, me.tenant_id); } });

  async function share(doc: Doc, ticket = false) {
    setSharing(true); setShareError(null);
    try {
      const name = (ticket ? 'ticket-' : doc.status === 'draft' ? 'DRAFT-' : '') + (doc.number || doc.id).replace(/\//g, '-') + '.pdf';
      await downloadAndShare(`/documents/${doc.id}/${ticket ? 'ticket' : 'pdf'}`, name, MIME.pdf, ticket ? t('Share job ticket', 'काम टिकट पठाउनुहोस्') : t('Share bill', 'बिल पठाउनुहोस्'));
    } catch (e) { setShareError(e); } finally { setSharing(false); }
  }

  return <>
    <Header title={query.data?.number || (query.data ? t('Draft', 'मस्यौदा') : '')} subtitle={query.data ? t(...(kindLabel[query.data.kind] ?? [query.data.kind, query.data.kind])) : undefined}
      actions={query.data && me.role !== 'Warehouse' ? <IconButton label={t('Share PDF', 'PDF पठाउनुहोस्')} onPress={() => share(query.data!)}><Share2 size={21} color={colors.ink}/></IconButton> : undefined}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <QueryView query={query}>{doc => {
        const state = docState(doc, me.today);
        const kind = doc.kind as string;
        const lines = (Array.isArray(doc.payload.lines) ? doc.payload.lines : []) as Record<string, string>[];
        const entries = (Array.isArray(doc.payload.entries) ? doc.payload.entries : []) as Record<string, string>[];
        const total = doc.status === 'draft' ? draftTotal(doc.payload as Record<string, unknown>) : Number(doc.total);
        const owed = ['sale', 'purchase_bill'].includes(kind) && doc.status === 'posted' ? Number(doc.outstanding) : 0;
        const finance = ['Owner', 'Accountant'].includes(me.role);
        const reversal = kind === 'transfer' ? { roles: ['Owner', 'Accountant', 'Warehouse'], label: t('Send the goods back', 'सामान फिर्ता पठाउनुहोस्'), ask: t(`Send the goods in ${doc.number} back to where they came from, dated today? They must still be in stock there.`, `${doc.number} का सामान आजको मितिमा फिर्ता पठाउने?`) }
          : kind === 'cash_transfer' ? { roles: ['Owner', 'Accountant'], label: t('Reverse money move', 'रकम सराइ उल्टाउनुहोस्'), ask: t(`Reverse ${doc.number}? The money goes back where it came from, dated today.`, `${doc.number} उल्टाउने? रकम आजको मितिमा फर्किन्छ।`) }
          : ['receipt', 'payment'].includes(kind) ? { roles: ['Owner', 'Accountant'], label: t('Reverse payment', 'भुक्तानी उल्टाउनुहोस्'), ask: t(`Reverse ${doc.number}? Use this when a cheque bounced or the payment was entered by mistake. The money comes off your ${doc.payload.account === '1010' ? 'bank' : 'cash'} balance today, and any invoice it paid becomes due again.`, `${doc.number} उल्टाउने? चेक बाउन्स भएमा वा गल्तीले लेखिएमा प्रयोग गर्नुहोस्।`) } : null;
        const openInvoices = (docs.data || []).filter(d => d.contact_id === doc.contact_id && d.status === 'posted' && d.kind === (kind === 'receipt' ? 'sale' : 'purchase_bill') && Number(d.outstanding) > 0);

        const shareActions = doc.status !== 'void' && <View style={{ gap: space.sm }}>
            {me.role !== 'Warehouse' && <Button variant={doc.status === 'posted' && owed <= 0 && ['sale', 'quotation', 'receipt'].includes(kind) ? 'primary' : 'quiet'} icon={<Share2 size={18} color={doc.status === 'posted' && owed <= 0 && ['sale', 'quotation', 'receipt'].includes(kind) ? colors.onForest : colors.ink}/>}
              title={doc.status === 'draft' ? t('Share draft PDF', 'मस्यौदा PDF पठाउनुहोस्') : t('Share PDF (WhatsApp, Viber…)', 'PDF पठाउनुहोस् (WhatsApp, Viber…)')} busy={sharing} onPress={() => share(doc)}/>}
            {me.role !== 'Warehouse' && doc.status !== 'draft' && ['sale', 'quotation', 'receipt'].includes(kind) && <PrintReceipt doc={doc} total={total} owed={owed}/>}
            {['sale', 'quotation'].includes(kind) && <Button variant="quiet" title={t('Share job ticket (no prices)', 'काम टिकट पठाउनुहोस् (मूल्य बिना)')} disabled={sharing} onPress={() => share(doc, true)}/>}
          </View>;
        const nextActions = doc.status === 'posted' && me.role !== 'Viewer' && <View style={{ gap: space.sm }}>
            <SectionTitle title={t('Next', 'अर्को काम')}/>
            {owed > 0 && <Button title={kind === 'sale' ? t('Record payment received', 'प्राप्त रकम लेख्नुहोस्') : t('Record payment to supplier', 'भुक्तानी लेख्नुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: kind === 'sale' ? 'receipt' : 'payment', reference: doc.id } })}/>}
            {owed > 0 && kind === 'sale' && doc.contact_name && <RemindButton name={doc.contact_name} phone={contacts.data?.find(c => c.id === doc.contact_id)?.phone}
              amount={owed} number={doc.number} since={state === 'overdue' ? doc.due_date : null}/>}
            {kind === 'sale' && doc.status === 'posted' && (me.document_kinds as string[]).includes('sale') && <Button variant="quiet" title={t('Repeat as a new sale', 'नयाँ बिक्रीमा दोहोर्‍याउनुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'sale', repeat: doc.id } })}/>}
            {['sale', 'goods_receipt'].includes(kind) && (me.document_kinds as string[]).includes(kind === 'sale' ? 'sale_return' : 'purchase_return') && <Button variant="quiet" title={t('Create a return', 'फिर्ता बनाउनुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: kind === 'sale' ? 'sale_return' : 'purchase_return', reference: doc.id } })}/>}
            {kind === 'goods_receipt' && finance && <Button variant="quiet" title={t('Create the supplier bill', 'आपूर्तिकर्ता बिल बनाउनुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'purchase_bill', reference: doc.id } })}/>}
            {['sale_return', 'purchase_return'].includes(kind) && finance && <Button variant="quiet" title={kind === 'sale_return' ? t('Refund the customer', 'ग्राहकलाई फिर्ता दिनुहोस्') : t('Record the supplier’s refund', 'आपूर्तिकर्ताको फिर्ता लेख्नुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: kind === 'sale_return' ? 'payment' : 'receipt', refund: doc.id } })}/>}
            {kind === 'journal' && finance && <Button variant="quiet" title={t('Reverse this journal', 'यो जर्नल उल्टाउनुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'journal', reference: doc.id } })}/>}
            {reversal && reversal.roles.includes(me.role) && (doc.reversed_by
              ? <Button variant="quiet" title={t('See the reversal', 'उल्टो प्रविष्टि हेर्नुहोस्')} onPress={() => router.push(`/documents/${doc.reversed_by}`)}/>
              : <Button variant="danger" title={reversal.label} busy={reverse.isPending} disabled={!online} onPress={() => Alert.alert(reversal.label, reversal.ask, [{ text: t('Cancel', 'रद्द'), style: 'cancel' }, { text: reversal.label, style: 'destructive', onPress: () => reverse.mutate() }])}/>)}
          </View>;

        return <>
          {failed && doc.status === 'draft' && <Notice tone="error">{t(`Saved as a draft, but posting failed: ${failed}`, `मस्यौदा सुरक्षित भयो, तर प्रविष्ट भएन: ${failed}`)}</Notice>}

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              {/* The stamp drops in once when this bill was just posted from the new-bill screen. */}
              <Stamp state={state} drop={!!done && doc.status === 'posted'}/>
              <DateText value={doc.date} size="small" color={colors.muted}/>
            </View>
            {doc.contact_name ? <Txt size="title" weight="bold" accessibilityRole="link">{doc.contact_name}</Txt> : null}
            {doc.contact_id && me.role !== 'Warehouse' && <Button small variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} title={t('Open their statement', 'उनको खाता हेर्नुहोस्')} onPress={() => router.push(`/contacts/${doc.contact_id}`)}/>}
            <Divider/>
            {lines.map((x, i) => <View key={i} style={{ paddingVertical: space.sm, gap: 2 }}>
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <Txt weight="semibold" style={{ flex: 1 }}>{x.name || t('Item', 'वस्तु')}</Txt>
                <Txt numeric weight="semibold">{npr(x.net || String(Number(x.quantity) * Number(x.unit_price) - Number(x.discount || 0)))}</Txt>
              </View>
              <Txt size="small" color={colors.muted}>{num(x.quantity)} {x.unit === 'base' || x.unit === 'pack' ? '' : x.unit} × {npr(x.unit_price)}{Number(x.discount) > 0 ? `  − ${npr(x.discount)}` : ''}</Txt>
              {!!x.description && <Txt size="small" color={colors.ink2}>{x.description}</Txt>}
            </View>)}
            {entries.map((x, i) => <Pair key={i} label={`${x.account}${x.name ? ` ${x.name}` : ''}`} value={Number(x.debit) > 0 ? `${t('Dr', 'डे')} ${npr(x.debit)}` : `${t('Cr', 'क्रे')} ${npr(x.credit)}`}/>)}
            {(lines.length > 0 || entries.length > 0) && <Divider/>}
            {doc.status !== 'draft' && Number(doc.payload.tax || 0) > 0 && <>
              <Pair label={t('Taxable amount', 'करयोग्य रकम')} value={npr(String(doc.payload.net))}/>
              <Pair label={t('VAT 13%', 'VAT १३%')} value={npr(String(doc.payload.tax))}/>
            </>}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: space.xs }}>
              <Txt weight="bold">{doc.status === 'draft' ? t('Estimated total', 'अनुमानित जम्मा') : t('Total', 'जम्मा')}</Txt>
              <View style={{ borderBottomWidth: 3, borderBottomColor: colors.ink, borderStyle: 'solid', paddingBottom: 1 }}>
                <Txt numeric selectable size="title" weight="heavy">{npr(total)}</Txt>
              </View>
            </View>
            {owed > 0 && <Pair label={t('Still due', 'बाँकी')}><Txt numeric selectable weight="bold" color={state === 'overdue' ? colors.error : colors.ink}>{npr(owed)}</Txt></Pair>}
            {doc.due_date && owed > 0 && <Pair label={t('Due date', 'भुक्तानी मिति')}><DateText value={doc.due_date} size="small" weight="semibold"/></Pair>}
            {kind === 'cash_transfer' && <>
              <Pair label={t('From', 'बाट')} value={`${me.warehouses.find(w => w.id === doc.warehouse_id)?.name ?? '—'}, ${doc.payload.from_account === '1010' ? t('bank', 'बैंक') : t('cash', 'नगद')}`}/>
              <Pair label={t('To', 'मा')} value={`${me.warehouses.find(w => w.id === (doc.payload.destination_id || doc.warehouse_id))?.name ?? '—'}, ${doc.payload.to_account === '1010' ? t('bank', 'बैंक') : t('cash', 'नगद')}`}/>
            </>}
            {kind === 'sale' && !!doc.payload.vat_bill_number && <Pair label={t('Physical VAT bill no.', 'भौतिक VAT बिल नं.')} value={String(doc.payload.vat_bill_number)}/>}
            {!!doc.payload.notes && <Txt size="small" color={colors.ink2}>{String(doc.payload.notes)}</Txt>}
            {doc.reference_id && <Button small variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} title={t('View the original document', 'मूल कागजात हेर्नुहोस्')} onPress={() => router.push(`/documents/${doc.reference_id}`)}/>}
          </Card>

          <ErrorNotice error={post.error || reverse.error || shareError || allocate.error}/>

          {doc.status === 'draft' && me.role !== 'Viewer' && <View style={{ gap: space.sm }}>
            <Notice tone="warning">{t('This is a draft. It isn’t in your books until you post it.', 'यो मस्यौदा हो। प्रविष्ट नगरेसम्म खातामा पर्दैन।')}</Notice>
            {!['quotation', 'purchase_order'].includes(kind) && <Button icon={<CheckCheck size={19} color={colors.onForest}/>} title={t('Post to your books', 'खातामा प्रविष्ट गर्नुहोस्')} busy={post.isPending} disabled={!online}
              onPress={() => Alert.alert(t('Post this transaction?', 'यो कारोबार प्रविष्ट गर्ने?'), t('Posted records can’t be edited. Mistakes are fixed with a return or a reversal.', 'प्रविष्ट कारोबार सम्पादन हुँदैन। गल्ती फिर्ता वा उल्टो प्रविष्टिबाट सच्याइन्छ।'), [{ text: t('Not yet', 'अहिले होइन'), style: 'cancel' }, { text: t('Post', 'प्रविष्ट'), onPress: () => post.mutate() }])}/>}
            <Button variant="quiet" icon={<PencilLine size={18} color={colors.ink}/>} title={t('Edit draft', 'मस्यौदा सम्पादन')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind, edit: doc.id } })}/>
          </View>}

          {/* Money still owed: collecting it comes before sharing the bill again. */}
          {owed > 0 ? <>{nextActions}{shareActions}</> : <>{shareActions}{nextActions}</>}

          {['sale', 'quotation'].includes(kind) && doc.status !== 'void' && <QuoteActions doc={doc}/>}

          {doc.status === 'posted' && ['receipt', 'payment'].includes(kind) && !doc.payload.refund && me.role !== 'Viewer' && openInvoices.length > 0 && <Card>
            <SectionTitle title={t('Set an advance against an invoice', 'अग्रिमलाई बीजकमा मिलाउनुहोस्')}/>
            <Select label={t('Open invoice', 'बाँकी बीजक')} value={allocateId} onChange={v => { setAllocateId(v); const d = openInvoices.find(x => x.id === v); if (d) setAllocateAmount(String(Math.min(Number(d.outstanding), Number(doc.total)))); }}
              options={openInvoices.map(d => ({ value: d.id, label: d.number || d.id, detail: t(`${npr(d.outstanding)} due`, `${npr(d.outstanding)} बाँकी`) }))} placeholder={t('Choose invoice', 'बीजक छान्नुहोस्')}/>
            {!!allocateId && <Field label={t('Amount', 'रकम')} prefix="Rs." value={allocateAmount} onChangeText={setAllocateAmount} keyboardType="decimal-pad"/>}
            <Button title={t('Set against invoice', 'बीजकमा मिलाउनुहोस्')} busy={allocate.isPending} disabled={!allocateId || !(Number(allocateAmount) > 0)} onPress={() => allocate.mutate()}/>
          </Card>}

          {doc.status === 'posted' && <Txt size="small" color={colors.muted} center>{t('Posted records are kept as they are. A return or reversal changes their effect.', 'प्रविष्ट कारोबार जस्ताको तस्तै रहन्छन्। फिर्ता वा उल्टो प्रविष्टिले असर बदल्छ।')}</Txt>}
        </>;
      }}</QueryView>
    </Screen>
  </>;
}

/* Quotation -> take an advance or turn it into an invoice; an invoice from a quotation links back. */
function QuoteActions({ doc }: { doc: Doc }) {
  const { me, t } = useApp();
  if (me.role === 'Viewer') return null;
  const kinds = me.document_kinds as string[];
  if (doc.kind === 'quotation') {
    if (doc.converted_to) return <Button variant="quiet" title={t(`Invoiced as ${doc.converted_to.number || 'a sale'}`, `${doc.converted_to.number || 'बीजक'} मा बदलियो`)} onPress={() => router.push(`/documents/${doc.converted_to!.id}`)}/>;
    return <View style={{ gap: 8 }}>
      {kinds.includes('sale') && <Button title={t('Turn into an invoice', 'बीजकमा बदल्नुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'sale', quote: doc.id } })}/>}
      {kinds.includes('receipt') && <Button variant="quiet" title={Number(doc.advance_paid) > 0 ? t(`Take more advance (${npr(doc.advance_paid)} paid)`, `थप अग्रिम लिनुहोस् (${npr(doc.advance_paid)} लिइसकेको)`) : t('Take an advance', 'अग्रिम लिनुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'receipt', advance: doc.id } })}/>}
    </View>;
  }
  return null;
}

