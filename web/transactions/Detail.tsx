import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck, Download, Trash2 } from 'lucide-react';
import { api, send, npr, num, type Doc } from '../api';
import { DateText, useApp, useData, refreshCompany } from '../context';
import { JobPanel, PrintButton, QuoteLinks } from '../jobs';
import { Button, ErrorNotice, Field, kindLabel, PageHeading, QueryState, Select, Status } from '../components';
import { Entry, draftTotal, movesStock, sets } from './shared';

export function Detail() {
  const { id } = useParams();
  const { t, me } = useApp();
  const cache = useQueryClient();
  const query = useData<Doc>(`/documents/${id}`);
  // A part-paid sale keeps the money paid now as a payment draft linked to it (made when the sale was saved).
  const sale = query.data?.kind === 'sale' ? query.data : undefined;
  const linked = useData<Doc[]>(`/documents?kind=receipt&contact_id=${sale?.contact_id || ''}`, !!sale?.contact_id);
  const paidNowDraft = linked.data?.find(d => d.reference_id === id && d.status === 'draft');
  // A draft's total is set when it is posted; until then its amount is in the payload.
  const paidNow = Number(paidNowDraft?.payload.amount ?? 0) || 0;
  const post = useMutation({
    mutationFn: () => {
      const key = `hisaab.post.${me.tenant_id}.${id}`;
      let token = sessionStorage.getItem(key);
      if (!token) {
        token = crypto.randomUUID();
        sessionStorage.setItem(key, token);
      }
      return send<Doc>(`/documents/${id}/post`, undefined, { 'Idempotency-Key': token });
    },
    onSuccess: () => refreshCompany(cache, me.tenant_id),
  });
  // A stock draft dated before the latest stock movement can't post (moving average cost); move it to that day and post.
  const stockFloor = me.company.last_stock_date;
  const tooEarly = (d: Doc) =>
    d.status === 'draft' && movesStock.includes(d.kind) && !!stockFloor && d.date < stockFloor;
  const moveAndPost = useMutation({
    mutationFn: async (to: string) => {
      await api<Doc>(`/documents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ date: to }),
        headers: { 'If-Match': String(query.data?.version) },
      });
      return post.mutateAsync();
    },
    onSettled: () => refreshCompany(cache, me.tenant_id),
  });
  // Undo a posted receipt or payment (a bounced cheque): a linked reversal dated today; the invoice it paid becomes due again.
  const reverse = useMutation({
    mutationFn: () => {
      const key = `hisaab.reverse.${me.tenant_id}.${id}`;
      let token = sessionStorage.getItem(key);
      if (!token) {
        token = crypto.randomUUID();
        sessionStorage.setItem(key, token);
      }
      return send<Doc>(`/documents/${id}/reverse`, undefined, { 'Idempotency-Key': token });
    },
    onSuccess: () => refreshCompany(cache, me.tenant_id),
  });
  const navigate = useNavigate();
  const listPath = (d: Doc) =>
    (d.kind as string) === 'cash_transfer' ? '/accounting' : sets.sales.includes(d.kind) ? '/sales' : '/purchases';
  // Drafts never reached the books, so discarding one needs no correction entry.
  const discard = useMutation({
    mutationFn: (d: Doc) =>
      api<void>(`/documents/${d.id}`, { method: 'DELETE', headers: { 'If-Match': String(d.version) } }),
    onSuccess: async (_, d) => {
      cache.removeQueries({ queryKey: [me.tenant_id, `/documents/${d.id}`] });
      await refreshCompany(cache, me.tenant_id);
      navigate(listPath(d));
    },
  });
  const [busy, setBusy] = useState(false);
  const [allocateId, setAllocateId] = useState('');
  const [allocateAmount, setAllocateAmount] = useState('0');
  const [error, setError] = useState<unknown>(null);
  const docs = useData<Doc[]>('/documents');
  async function allocate() {
    setBusy(true);
    setError(null);
    try {
      await send(`/payments/${id}/allocate`, { allocations: [{ document_id: allocateId, amount: allocateAmount }] });
      await refreshCompany(cache, me.tenant_id);
      setAllocateId('');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <QueryState query={query} back={{ to: '/sales', label: t('Back to transactions', 'कारोबारमा फर्कनुहोस्') }}>
      {doc => (
        <>
          <Link className="back-link" to={listPath(doc)}>
            <ArrowLeft size={15} />
            {t('Back to transactions', 'कारोबारमा फर्कनुहोस्')}
          </Link>
          <PageHeading
            title={doc.number || t('Draft transaction', 'मस्यौदा कारोबार')}
            description={
              doc.kind === 'stock_adjustment'
                ? doc.payload.adjustment === 'decrease'
                  ? t('Stock adjustment: stock reduced', 'मौज्दात समायोजन: मौज्दात घटाइयो')
                  : t('Stock adjustment: stock added', 'मौज्दात समायोजन: मौज्दात थपियो')
                : t(...kindLabel[doc.kind])
            }
            action={
              <div className="heading-actions">
                <Status status={doc.status} />
                {me.role !== 'Warehouse' && (
                  <a className="button quiet" href={`/api/v1/documents/${doc.id}/pdf`} target="_blank" rel="noreferrer">
                    <Download size={16} />
                    {doc.status === 'draft'
                      ? t('Download draft PDF', 'ड्राफ्ट PDF डाउनलोड')
                      : t('Download PDF', 'PDF डाउनलोड')}
                  </a>
                )}
                {me.role !== 'Warehouse' && (
                  <PrintButton
                    doc={doc}
                    primary={doc.status === 'posted' && ['sale', 'quotation', 'receipt'].includes(doc.kind)}
                  />
                )}
                {['sale', 'quotation'].includes(doc.kind) && doc.status !== 'void' && <PrintButton doc={doc} ticket />}
                {doc.status === 'draft' && me.role !== 'Viewer' && !tooEarly(doc) && (
                  <>
                    <Link className="button quiet" to={`/new/${doc.kind}?edit=${doc.id}`}>
                      {t('Edit draft', 'मस्यौदा सम्पादन')}
                    </Link>
                    <Button busy={post.isPending} disabled={!navigator.onLine} onClick={() => post.mutate()}>
                      <CheckCheck size={17} />
                      {t('Post transaction', 'कारोबार प्रविष्ट गर्नुहोस्')}
                    </Button>
                  </>
                )}
                {doc.status === 'draft' && me.role !== 'Viewer' && (
                  <button
                    type="button"
                    className="button quiet"
                    disabled={discard.isPending || !navigator.onLine}
                    onClick={() => {
                      if (
                        window.confirm(
                          t(
                            'Delete this draft? It was never posted, so your books don’t change. This can’t be undone.',
                            'यो मस्यौदा मेटाउने? यो प्रविष्ट भएको थिएन, त्यसैले हिसाब बदलिँदैन। यो फिर्ता गर्न सकिँदैन।',
                          ),
                        )
                      )
                        discard.mutate(doc);
                    }}
                  >
                    <Trash2 size={16} />
                    {discard.isPending ? t('Deleting…', 'मेटाउँदै…') : t('Delete draft', 'मस्यौदा मेटाउनुहोस्')}
                  </button>
                )}
              </div>
            }
          />
          <ErrorNotice error={moveAndPost.error || post.error || reverse.error || discard.error || error} />
          {tooEarly(doc) && stockFloor && (
            <div className="notice warning" role="status">
              <span>
                {t('Stock has already moved on', 'मौज्दात यो मितिमा सरिसकेको छ:')} <DateText value={stockFloor} />
                {t(', so this draft, dated ', '। यो मस्यौदाको मिति ')}
                <DateText value={doc.date} />
                {t(
                  ', can’t be posted as it is. Stock is valued at its average cost on each date, so a sale can’t go before later ones.',
                  ' भएकाले यसलाई यसै रूपमा प्रविष्ट गर्न सकिँदैन। मौज्दातको लागत मितिअनुसार औसतमा निकालिन्छ।',
                )}
              </span>
              {me.role !== 'Viewer' && (
                <div className="heading-actions">
                  <Button
                    busy={moveAndPost.isPending}
                    disabled={!navigator.onLine}
                    onClick={() => moveAndPost.mutate(stockFloor)}
                  >
                    <CheckCheck size={17} />
                    {t('Post dated', 'यो मितिमा प्रविष्ट:')} <DateText value={stockFloor} />
                  </Button>
                  <Link className="button quiet" to={`/new/${doc.kind}?edit=${doc.id}`}>
                    {t('Choose another date', 'अर्को मिति छान्नुहोस्')}
                  </Link>
                </div>
              )}
            </div>
          )}
          {doc.kind === 'sale' && paidNow > 0 && (doc.status === 'draft' || Number(doc.outstanding) > 0) && (
            <div className="notice info" role="status">
              {doc.status === 'draft'
                ? t(
                    `The customer paid ${npr(paidNow)} now. Post this sale, then record that payment.`,
                    `ग्राहकले अहिले ${npr(paidNow)} तिर्नुभयो। बिक्री प्रविष्ट गरेपछि त्यो भुक्तानी लेख्नुहोस्।`,
                  )
                : t(
                    `Record the ${npr(paidNow)} the customer paid now.`,
                    `ग्राहकले अहिले तिरेको ${npr(paidNow)} लेख्नुहोस्।`,
                  )}{' '}
              {doc.status === 'posted' && paidNowDraft && (
                <Link to={`/documents/${paidNowDraft.id}`}>{t('Open that payment', 'त्यो भुक्तानी खोल्नुहोस्')}</Link>
              )}
            </div>
          )}
          {doc.status === 'posted' && (
            <div className="notice success">
              <CheckCheck size={18} />
              {t(
                'Posted and preserved in your books. Use a linked correction to change its financial effect.',
                'प्रविष्ट कारोबार सुरक्षित छ। असर परिवर्तन गर्न सम्बन्धित सुधार प्रविष्ट गर्नुहोस्।',
              )}
            </div>
          )}
          <section className="panel document-sheet">
            <div className="document-meta">
              <div>
                <span>{t('Customer / supplier', 'ग्राहक / आपूर्तिकर्ता')}</span>
                <strong>
                  {doc.contact_id ? <Link to={`/contacts/${doc.contact_id}`}>{doc.contact_name}</Link> : '—'}
                </strong>
              </div>
              <div>
                <span>{t('Transaction date', 'कारोबार मिति')}</span>
                <strong>
                  <DateText value={doc.date} />
                </strong>
              </div>
              <div>
                <span>{t('Due date', 'भुक्तानी मिति')}</span>
                <strong>
                  <DateText value={doc.due_date} />
                </strong>
              </div>
              {(doc.kind as string) === 'cash_transfer' &&
                (() => {
                  const place = (id: unknown, account: unknown) =>
                    `${me.warehouses.find(w => w.id === id)?.name ?? '—'}, ${account === '1010' ? t('Bank account', 'बैंक खाता') : t('Cash in hand', 'हातमा नगद')}`;
                  return (
                    <>
                      <div>
                        <span>{t('From', 'बाट')}</span>
                        <strong>{place(doc.warehouse_id, doc.payload.from_account)}</strong>
                      </div>
                      <div>
                        <span>{t('To', 'मा')}</span>
                        <strong>{place(doc.payload.destination_id || doc.warehouse_id, doc.payload.to_account)}</strong>
                      </div>
                    </>
                  );
                })()}
              {doc.reference_id && (
                <div>
                  <span>{t('Original document', 'मूल कागजात')}</span>
                  <Link to={`/documents/${doc.reference_id}`}>{t('View original', 'मूल हेर्नुहोस्')}</Link>
                </div>
              )}
            </div>
            {Array.isArray(doc.payload.lines) && doc.payload.lines.length > 0 && (
              <div className="table-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>{t('Product', 'वस्तु')}</th>
                      <th className="numeric">{t('Quantity', 'परिमाण')}</th>
                      <th className="numeric">
                        {doc.kind === 'stock_adjustment' ? t('Unit cost', 'प्रति एकाइ लागत') : t('Rate', 'दर')}
                      </th>
                      <th className="numeric">
                        {doc.kind === 'stock_adjustment' ? t('Value', 'मूल्य') : t('Net amount', 'खुद रकम')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(doc.payload.lines as Array<Record<string, string>>).map((x, i) => (
                      <tr key={i}>
                        <td>
                          {x.missing_product ? (
                            <strong className="at-risk">
                              {t(
                                'Product not found. Edit this line before posting.',
                                'वस्तु भेटिएन। पोस्ट गर्नुअघि यो लाइन सच्याउनुहोस्।',
                              )}
                            </strong>
                          ) : (
                            x.name || t('Unnamed product', 'नाम नभएको वस्तु')
                          )}
                          {x.description && <small className="line-detail">{x.description}</small>}
                        </td>
                        <td className="numeric">
                          {num(x.quantity)} {x.unit_label || (x.unit === 'base' || x.unit === 'pack' ? '' : x.unit)}
                        </td>
                        {doc.kind === 'stock_adjustment' ? (
                          <>
                            <td className="numeric">
                              {x.cost && Number(x.quantity) ? npr(Number(x.cost) / Number(x.quantity)) : '—'}
                            </td>
                            <td className="numeric">
                              {x.cost ? `${doc.payload.adjustment === 'decrease' ? '−' : '+'}${npr(x.cost)}` : '—'}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="numeric">{npr(x.unit_price)}</td>
                            <td className="numeric">
                              {npr(
                                x.net || String(Number(x.quantity) * Number(x.unit_price) - Number(x.discount || 0)),
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {Array.isArray(doc.payload.entries) && doc.payload.entries.length > 0 && (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th className="numeric">Debit</th>
                      <th className="numeric">Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(doc.payload.entries as Entry[]).map((x, i) => (
                      <tr key={i}>
                        <td>{x.account}</td>
                        <td className="numeric">{npr(x.debit)}</td>
                        <td className="numeric">{npr(x.credit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="document-totals">
              {doc.status !== 'draft' && Number(doc.payload.tax || 0) > 0 && (
                <>
                  <span className="vat-row">
                    {t('Taxable amount', 'करयोग्य रकम')}
                    <strong>{npr(String(doc.payload.net))}</strong>
                  </span>
                  <span className="vat-row">
                    {t('VAT 13%', 'VAT 13%')}
                    <strong>{npr(String(doc.payload.tax))}</strong>
                  </span>
                </>
              )}
              <span>
                {doc.status === 'draft' ? t('Estimated total', 'अनुमानित जम्मा') : t('Total', 'जम्मा')}
                <strong>{npr(doc.status === 'draft' ? draftTotal(doc.payload) : doc.total)}</strong>
              </span>
              {['sale', 'purchase_bill'].includes(doc.kind) && doc.status !== 'draft' && (
                <span>
                  {t('Outstanding', 'बाँकी')}
                  <strong>{npr(doc.outstanding)}</strong>
                </span>
              )}
            </div>
            {doc.kind === 'sale' && !!doc.payload.vat_bill_number && (
              <p className="vat-bill-ref">
                {t('Physical VAT bill no.', 'भौतिक VAT बिल नं.')} <strong>{String(doc.payload.vat_bill_number)}</strong>
              </p>
            )}
            {!!doc.payload.notes && (
              <div className="document-notes">
                <h2>{t('Notes', 'टिप्पणी')}</h2>
                <p>{String(doc.payload.notes)}</p>
              </div>
            )}
          </section>
          <QuoteLinks doc={doc} />
          <JobPanel doc={doc} />
          {doc.status === 'posted' && me.role !== 'Viewer' && (
            <div className="action-links">
              {['sale_return', 'purchase_return'].includes(doc.kind) && ['Owner', 'Accountant'].includes(me.role) && (
                <Link
                  className="button quiet"
                  to={`/new/${doc.kind === 'sale_return' ? 'payment' : 'receipt'}?refund=${doc.id}`}
                >
                  {doc.kind === 'sale_return'
                    ? t('Refund customer', 'ग्राहकलाई फिर्ता दिनुहोस्')
                    : t('Record supplier refund', 'आपूर्तिकर्ताको फिर्ता लेख्नुहोस्')}
                </Link>
              )}
              {(() => {
                const kind = doc.kind as string;
                const how =
                  kind === 'transfer'
                    ? {
                        roles: ['Owner', 'Accountant', 'Warehouse'],
                        label: t('Send the goods back', 'सामान फिर्ता पठाउनुहोस्'),
                        ask: t(
                          `Send the goods in ${doc.number} back to where they came from, dated today? They must still be in stock there.`,
                          `${doc.number} का सामान आजको मितिमा जहाँबाट आएका थिए त्यहीँ फिर्ता पठाउने? ती सामान त्यहाँ अझै मौज्दातमा हुनुपर्छ।`,
                        ),
                      }
                    : kind === 'cash_transfer'
                      ? {
                          roles: ['Owner', 'Accountant'],
                          label: t('Reverse money move', 'रकम सराइ उल्टाउनुहोस्'),
                          ask: t(
                            `Reverse ${doc.number}? The money goes back to where it came from, dated today. Use this when the move was entered by mistake.`,
                            `${doc.number} उल्टाउने? रकम आजको मितिमा जहाँबाट आएको थियो त्यहीँ फर्किन्छ। गल्तीले लेखिएमा प्रयोग गर्नुहोस्।`,
                          ),
                        }
                      : ['receipt', 'payment'].includes(kind)
                        ? {
                            roles: ['Owner', 'Accountant'],
                            label: t('Reverse payment', 'भुक्तानी उल्टाउनुहोस्'),
                            ask: t(
                              `Reverse ${doc.number}? Use this when a cheque bounced or the payment was entered by mistake. The money comes off your ${doc.payload.account === '1010' ? 'bank' : 'cash'} balance today, and any invoice it paid becomes due again.`,
                              `${doc.number} उल्टाउने? चेक बाउन्स भएमा वा गल्तीले लेखिएमा प्रयोग गर्नुहोस्।`,
                            ),
                          }
                        : null;
                if (!how || !how.roles.includes(me.role)) return null;
                return doc.reversed_by ? (
                  <Link className="button quiet" to={`/documents/${doc.reversed_by}`}>
                    {t('See reversal', 'उल्टो प्रविष्टि हेर्नुहोस्')}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="button quiet"
                    disabled={reverse.isPending || !navigator.onLine}
                    onClick={() => {
                      if (window.confirm(how.ask)) reverse.mutate();
                    }}
                  >
                    {reverse.isPending ? t('Reversing…', 'उल्टाउँदै…') : how.label}
                  </button>
                );
              })()}
              {doc.kind === 'sale' && doc.status === 'posted' && (me.document_kinds as string[]).includes('sale') && (
                <Link className="button quiet" to={`/new/sale?repeat=${doc.id}`}>
                  {t('Repeat as new draft', 'नयाँ मस्यौदामा दोहोर्याउनुहोस्')}
                </Link>
              )}
              {['sale', 'purchase_bill'].includes(doc.kind) && Number(doc.outstanding) > 0 && (
                <Link
                  className="button"
                  to={
                    paidNowDraft
                      ? `/documents/${paidNowDraft.id}`
                      : `/new/${doc.kind === 'sale' ? 'receipt' : 'payment'}?reference=${doc.id}`
                  }
                >
                  {t('Record payment', 'भुक्तानी लेख्नुहोस्')}
                </Link>
              )}
              {['sale', 'goods_receipt'].includes(doc.kind) && (
                <Link
                  className="button quiet"
                  to={`/new/${doc.kind === 'sale' ? 'sale_return' : 'purchase_return'}?reference=${doc.id}`}
                >
                  {t('Create return', 'फिर्ता बनाउनुहोस्')}
                </Link>
              )}
              {doc.kind === 'goods_receipt' && ['Owner', 'Accountant'].includes(me.role) && (
                <Link className="button" to={`/new/purchase_bill?reference=${doc.id}`}>
                  {t('Create supplier bill', 'आपूर्तिकर्ता बीजक बनाउनुहोस्')}
                </Link>
              )}
              {doc.kind === 'journal' && ['Owner', 'Accountant'].includes(me.role) && (
                <Link className="button quiet" to={`/new/journal?reference=${doc.id}`}>
                  {t('Reverse journal', 'उल्टो जर्नल बनाउनुहोस्')}
                </Link>
              )}
            </div>
          )}
          {doc.status === 'posted' && ['receipt', 'payment'].includes(doc.kind) && me.role !== 'Viewer' && (
            <section className="panel form-panel">
              <h2>{t('Allocate an advance', 'अग्रिम रकम मिलान')}</h2>
              <div className="form-grid">
                <Select
                  label={t('Outstanding invoice', 'बाँकी बीजक')}
                  value={allocateId}
                  onChange={e => setAllocateId(e.target.value)}
                >
                  <option value="">{t('Choose invoice', 'बीजक छान्नुहोस्')}</option>
                  {docs.data
                    ?.filter(
                      d =>
                        d.contact_id === doc.contact_id &&
                        d.status === 'posted' &&
                        d.kind === (doc.kind === 'receipt' ? 'sale' : 'purchase_bill') &&
                        Number(d.outstanding) > 0,
                    )
                    .map(d => (
                      <option key={d.id} value={d.id}>
                        {d.number} ({npr(d.outstanding)})
                      </option>
                    ))}
                </Select>
                <Field
                  label={t('Amount to allocate', 'मिलान रकम')}
                  type="number"
                  min="0.01"
                  step="any"
                  value={allocateAmount}
                  onChange={e => setAllocateAmount(e.target.value)}
                />
              </div>
              <Button busy={busy} disabled={!allocateId || Number(allocateAmount) <= 0} onClick={allocate}>
                {t('Allocate payment', 'रकम मिलान')}
              </Button>
            </section>
          )}
        </>
      )}
    </QueryState>
  );
}
