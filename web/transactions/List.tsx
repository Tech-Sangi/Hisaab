import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, Clock3, FileText, PencilLine, Plus } from 'lucide-react';
import { npr, type Doc } from '../api';
import { useApp, useData } from '../context';
import { Sparkline } from '../charts';
import { DocumentsTable, Empty, kindLabel, PageHeading, QueryState, SearchInput } from '../components';
import { sets } from './shared';

export function TransactionList({ area }: { area: 'sales' | 'purchases' }) {
  const { t, me } = useApp();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') || '';
  const kind = params.get('kind') || 'all';
  const status = params.get('status') === 'draft' ? 'draft' : '';
  const query = useData<Doc[]>(`/documents?kind=${sets[area].join(',')}`);
  const actions = me.document_kinds.filter(kind => sets[area].includes(kind));
  const primary = actions[0];
  const update = (key: string, value: string) =>
    setParams(p => {
      value ? p.set(key, value) : p.delete(key);
      return p;
    });
  return (
    <>
      <PageHeading
        title={area === 'sales' ? t('Sales', 'बिक्री') : t('Purchases', 'खरिद')}
        description={
          area === 'sales'
            ? t('Every invoice, payment, and customer balance in one place.', 'बीजक, भुक्तानी र ग्राहकको बाँकी एकै ठाउँमा।')
            : t('Track what you order, receive, and owe.', 'खरिद आदेश, सामान प्राप्ति र तिर्नुपर्ने रकमको हिसाब।')
        }
        action={
          primary && (
            <Link className="button" to={`/new/${primary}`}>
              <Plus size={17} />
              {primary === 'sale'
                ? t('New invoice', 'नयाँ बीजक')
                : primary === 'purchase_order'
                  ? t('New purchase order', 'नयाँ खरिद आदेश')
                  : t(...kindLabel[primary])}
            </Link>
          )
        }
      />
      <div className="action-links phone-hide">
        {actions.slice(1).map(k => (
          <Link key={k} className="button quiet" to={`/new/${k}`}>
            <Plus size={15} />
            {t(...kindLabel[k])}
          </Link>
        ))}
      </div>
      {actions.length > 1 && (
        <details className="more-actions phone-only">
          <summary>{t('More actions', 'थप काम')}</summary>
          <div>
            {actions.slice(1).map(k => (
              <Link key={k} className="button quiet" to={`/new/${k}`}>
                <Plus size={15} />
                {t(...kindLabel[k])}
              </Link>
            ))}
          </div>
        </details>
      )}
      <QueryState query={query}>
        {docs => {
          const tabs =
            area === 'sales' ? ['sale', 'quotation', 'receipt'] : ['purchase_order', 'goods_receipt', 'purchase_bill'];
          const posted = docs.filter(d => d.status === 'posted');
          const sum = (k: string, f: 'total' | 'outstanding' = 'total') =>
            posted.filter(d => d.kind === k).reduce((s, d) => s + Number(d[f]), 0);
          const billKind = area === 'sales' ? 'sale' : 'purchase_bill',
            cashKind = area === 'sales' ? 'receipt' : 'payment';
          // Weekly totals for the last 12 weeks, oldest first; quiet weeks count as zero.
          const series = (k: string) => {
            const end = new Date(me.today + 'T12:00:00').getTime();
            const weeks = Array(12).fill(0);
            posted
              .filter(d => d.kind === k)
              .forEach(d => {
                const back = Math.floor((end - new Date(d.date + 'T12:00:00').getTime()) / (7 * 86400000));
                if (back >= 0 && back < 12) weeks[11 - back] += Number(d.total);
              });
            return weeks;
          };
          // Open balance by how far past the due date it is, for the "still to collect / pay" tile.
          const daysLate = (d: Doc) =>
            d.due_date
              ? Math.round(
                  (new Date(me.today + 'T12:00:00').getTime() - new Date(d.due_date + 'T12:00:00').getTime()) /
                    86400000,
                )
              : 0;
          const open = posted.filter(d => d.kind === billKind && Number(d.outstanding) > 0);
          const ageParts = [
            [t('Not due', 'भाका बाँकी'), (n: number) => n <= 0, 'b0'],
            [t('1–30 days late', '१–३० दिन ढिला'), (n: number) => n > 0 && n <= 30, 'b1'],
            [t('31–60 days late', '३१–६० दिन ढिला'), (n: number) => n > 30 && n <= 60, 'b2'],
            [t('Over 60 days late', '६० दिनभन्दा बढी ढिला'), (n: number) => n > 60, 'b3'],
          ].map(([label, test, cls]) => ({
            label: label as string,
            cls: cls as string,
            value: open
              .filter(d => (test as (n: number) => boolean)(daysLate(d)))
              .reduce((s2, d) => s2 + Number(d.outstanding), 0),
          }));
          const lateTotal = ageParts.slice(1).reduce((s2, p) => s2 + p.value, 0);
          const drafts = docs.filter(d => d.status === 'draft');
          const draftParts = [...new Set(drafts.map(d => d.kind))].map((k, i) => ({
            label: t(...kindLabel[k]),
            cls: `p${i % 6}`,
            value: drafts.filter(d => d.kind === k).length,
          }));
          const miniBar = (
            parts: { label: string; cls: string; value: number }[],
            label: string,
            fmt: (v: number) => string,
          ) => {
            const total = parts.reduce((s2, p) => s2 + p.value, 0);
            return (
              <div
                className="kpi-bar"
                role="img"
                aria-label={
                  total
                    ? `${label}: ${parts
                        .filter(p => p.value)
                        .map(p => `${p.label} ${fmt(p.value)}`)
                        .join(', ')}`
                    : `${label}: ${t('none', 'छैन')}`
                }
              >
                {parts
                  .filter(p => p.value > 0)
                  .map((p, i) => (
                    <span
                      key={p.cls}
                      className={`grow-x ${p.cls}`}
                      style={{ width: `${(p.value / total) * 100}%`, animationDelay: `${500 + i * 120}ms` }}
                      title={`${p.label}: ${fmt(p.value)}`}
                    />
                  ))}
              </div>
            );
          };
          const tiles = [
            {
              icon: <FileText size={17} />,
              label: area === 'sales' ? t('Invoiced', 'बीजक गरिएको') : t('Billed', 'बिल गरिएको'),
              value: npr(sum(billKind)),
              note: `${posted.filter(d => d.kind === billKind).length} ${area === 'sales' ? t('invoices', 'बीजक') : t('bills', 'बिल')}`,
              spark: series(billKind),
            },
            {
              icon: <ArrowDownLeft size={17} />,
              label: area === 'sales' ? t('Received', 'प्राप्त') : t('Paid out', 'भुक्तानी गरिएको'),
              value: npr(sum(cashKind)),
              note: `${posted.filter(d => d.kind === cashKind).length} ${area === 'sales' ? t('receipts', 'प्राप्ति') : t('payments', 'भुक्तानी')}`,
              spark: series(cashKind),
            },
            {
              icon: <Clock3 size={17} />,
              label: area === 'sales' ? t('Still to collect', 'उठाउन बाँकी') : t('Still to pay', 'तिर्न बाँकी'),
              value: npr(sum(billKind, 'outstanding')),
              note:
                lateTotal > 0
                  ? t(
                      `${open.length} open, ${npr(lateTotal)} past due`,
                      `${open.length} खुला, ${npr(lateTotal)} भाका नाघेको`,
                    )
                  : t(`${open.length} open, none past due`, `${open.length} खुला, भाका नाघेको छैन`),
              risk: true,
              chart: open.length ? (
                <>
                  {miniBar(
                    ageParts,
                    area === 'sales'
                      ? t('Still to collect by age', 'उमेर अनुसार उठाउन बाँकी')
                      : t('Still to pay by age', 'उमेर अनुसार तिर्न बाँकी'),
                    npr,
                  )}
                  <div className="kpi-bar-key">
                    {ageParts.map(p => (
                      <span key={p.cls}>
                        <i className={`dot ${p.cls}`} />
                        {p.label.replace(/ late$/, '').replace(/ ढिला$/, '')}
                      </span>
                    ))}
                  </div>
                </>
              ) : undefined,
            },
            {
              icon: <PencilLine size={17} />,
              label: t('Drafts', 'मस्यौदा'),
              value: String(docs.filter(d => d.status === 'draft').length),
              note: drafts.length
                ? t('saved, not yet in your books', 'सुरक्षित, खातामा प्रविष्ट हुन बाँकी')
                : t('nothing waiting to post', 'प्रविष्ट गर्न बाँकी केही छैन'),
              chart: (
                <>
                  {miniBar(draftParts, t('Drafts by type', 'प्रकार अनुसार मस्यौदा'), v => String(v))}
                  {drafts.length > 0 && (
                    <div className="kpi-bar-key">
                      {draftParts.map(p => (
                        <span key={p.cls}>
                          <i className={`dot ${p.cls}`} />
                          {p.label} {p.value}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ),
            },
          ];
          const filtered = docs.filter(
            d =>
              (kind === 'all' || d.kind === kind) &&
              (!status || d.status === status) &&
              `${d.number} ${d.contact_name} ${d.payload.notes}`.toLowerCase().includes(search.toLowerCase()),
          );
          return (
            <>
              <div className="kpi-row">
                {tiles.map(x => (
                  <div key={x.label} className="kpi">
                    <span className="kpi-label">
                      <span className="kpi-icon">{x.icon}</span>
                      {x.label}
                    </span>
                    <strong className={x.risk && x.value !== npr(0) ? 'kpi-value risk' : 'kpi-value'}>{x.value}</strong>
                    <small>{x.note}</small>
                    {'chart' in x && x.chart && <div className="kpi-chart">{x.chart}</div>}
                    {'spark' in x && x.spark && (
                      <Sparkline
                        values={x.spark as number[]}
                        label={t(`${x.label} each week, last 12 weeks`, `${x.label}, पछिल्ला १२ हप्ता`)}
                      />
                    )}
                  </div>
                ))}
              </div>
              <section className="panel">
                <div className="table-toolbar">
                  <div
                    className="segmented tabs-count"
                    role="group"
                    aria-label={t('Transaction type', 'कारोबारको प्रकार')}
                  >
                    <button type="button" aria-pressed={kind === 'all'} onClick={() => update('kind', 'all')}>
                      {t('All', 'सबै')}
                      <b>{docs.length}</b>
                    </button>
                    {tabs.map(k => (
                      <button type="button" key={k} aria-pressed={kind === k} onClick={() => update('kind', k)}>
                        {t(...kindLabel[k])}
                        <b>{docs.filter(d => d.kind === k).length}</b>
                      </button>
                    ))}
                  </div>
                  <SearchInput
                    value={search}
                    onChange={v => update('q', v)}
                    placeholder={t('Search transactions', 'कारोबार खोज्नुहोस्')}
                  />
                </div>
                {status && (
                  <p className="filter-note" role="status">
                    {t(
                      'Showing drafts only. They are not in your books until posted.',
                      'मस्यौदा मात्र देखाउँदै। प्रविष्ट नगरेसम्म खातामा पर्दैनन्।',
                    )}{' '}
                    <button type="button" className="text-button" onClick={() => update('status', '')}>
                      {t('Show all transactions', 'सबै कारोबार देखाउनुहोस्')}
                    </button>
                  </p>
                )}
                {filtered.length || !docs.length ? (
                  <DocumentsTable docs={filtered} />
                ) : (
                  <Empty
                    title={t('No matching transactions', 'मिल्दो कारोबार छैन')}
                    description={t(
                      `No results for “${search}”. Clear your filters to see all records.`,
                      `“${search}” को परिणाम छैन। फिल्टर हटाउनुहोस्।`,
                    )}
                    action={
                      <button className="button quiet" onClick={() => setParams({})}>
                        {t('Clear filters', 'फिल्टर हटाउनुहोस्')}
                      </button>
                    }
                  />
                )}
                <div className="table-footnote">
                  {t(
                    'Totals and counts cover the most recent 200 transactions. Posted records are preserved in your books.',
                    'योग र सङ्ख्या हालका २०० कारोबारका हुन्। प्रविष्ट कारोबार सुरक्षित छन्।',
                  )}
                </div>
              </section>
            </>
          );
        }}
      </QueryState>
    </>
  );
}
