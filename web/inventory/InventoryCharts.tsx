import { Link } from 'react-router-dom';
import { npr, num, type Stock } from '../api';
import { useApp } from '../context';
import { Donut, RingMoney, StackBar } from '../charts';

type StockRow = Pick<
  Stock,
  'product_id' | 'name' | 'unit' | 'category' | 'warehouse' | 'warehouse_id' | 'quantity' | 'reorder_level' | 'value'
>;

/* Two pictures of the stock: which products are closest to running out, and where the money is tied up. */
export function InventoryCharts({ rows, finance }: { rows: StockRow[]; finance: boolean }) {
  const { t, warehouse: viewing } = useApp();
  const products = Object.values(
    rows.reduce(
      (m, x) => {
        const p =
          m[x.product_id] ||
          (m[x.product_id] = {
            id: x.product_id,
            name: x.name,
            unit: x.unit,
            qty: 0,
            reorder: Number(x.reorder_level),
            value: 0,
            category: x.category,
          });
        p.qty += Number(x.quantity);
        p.value += Number(x.value || 0);
        return m;
      },
      {} as Record<
        string,
        { id: string; name: string; unit: string; qty: number; reorder: number; value: number; category: string }
      >,
    ),
  );
  const watched = products
    .filter(p => p.reorder > 0)
    .sort((a, b) => a.qty / a.reorder - b.qty / b.reorder)
    .slice(0, 6);
  const sumBy = (key: 'category' | 'warehouse') =>
    Object.entries(
      rows.reduce(
        (m, x) => {
          if (x.warehouse_id || key === 'category') m[x[key]] = (m[x[key]] || 0) + Number(x.value || 0);
          return m;
        },
        {} as Record<string, number>,
      ),
    ).sort((a, b) => b[1] - a[1]);
  const categories = sumBy('category')
    .filter(([, v]) => v > 0)
    .slice(0, 5);
  const total = categories.reduce((s, [, v]) => s + v, 0);
  const places = sumBy('warehouse');
  if (!watched.length && !(finance && total)) return null;
  return (
    <div className={`chart-band ${finance && total && watched.length ? '' : 'single'}`}>
      {watched.length > 0 && (
        <section className="card" aria-labelledby="cover-title">
          <div className="card-head">
            <div>
              <h2 id="cover-title">{t('Stock against reorder level', 'न्यूनतम मौज्दातसँग तुलना')}</h2>
              <p>
                {viewing
                  ? t('Closest to running out first, in this warehouse', 'सकिन लागेको पहिले, यो गोदामको')
                  : t('Closest to running out first, all warehouses together', 'सकिन लागेको पहिले, सबै गोदाम जोडेर')}
              </p>
            </div>
            <Link className="text-link" to="/inventory?low=true">
              {t('Low stock', 'कम मौज्दात')}
            </Link>
          </div>
          <ul className="cover-bars">
            {watched.map((p, i) => {
              const scale = p.reorder * 2;
              const low = p.qty < p.reorder;
              return (
                <li key={p.id}>
                  <span className="name">{p.name}</span>
                  <span className="qty">
                    <b>{num(p.qty)}</b> / {num(p.reorder)} {p.unit}
                  </span>
                  <span
                    className="cover-track"
                    role="img"
                    aria-label={`${p.name}: ${num(p.qty)} ${p.unit} on hand, reorder at ${num(p.reorder)}`}
                  >
                    <span
                      className={`fill grow-x ${low ? 'warn' : ''}`}
                      style={{ width: `${Math.min(p.qty / scale, 1) * 100}%`, animationDelay: `${250 + i * 90}ms` }}
                    />
                    <span className="mark" style={{ left: '50%' }} />
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="cover-key">
            <span>
              <i className="dot" style={{ background: 'var(--chart-straw)' }} />
              {t('Below reorder level', 'न्यूनतमभन्दा कम')}
            </span>
            <span>
              <i className="dot fine" />
              {t('Enough stock', 'पर्याप्त')}
            </span>
            <span>
              <i className="mark-key" />
              {t('Reorder level', 'न्यूनतम तह')}
            </span>
          </div>
        </section>
      )}
      {finance && total > 0 && (
        <section className="card" aria-labelledby="value-title">
          <div className="card-head">
            <div>
              <h2 id="value-title">{t('Where the stock value sits', 'मौज्दात मूल्य कहाँ छ')}</h2>
              <p>{t('At moving average cost', 'चल औसत लागतमा')}</p>
            </div>
          </div>
          <Donut
            label={categories.map(([c, v]) => `${c} ${npr(v)}`).join(', ')}
            parts={categories.map(([, v], i) => ({ value: v, className: `seg-${i}` }))}
          >
            <span>{t('Stock value', 'मौज्दात मूल्य')}</span>
            <RingMoney value={total} />
          </Donut>
          <ul className="donut-legend">
            {categories.map(([c, v], i) => (
              <li key={c}>
                <i className={`dot seg-${i}`} />
                <span>{c}</span>
                <strong>{npr(v)}</strong>
                <small>{Math.round((v / total) * 100)}%</small>
              </li>
            ))}
          </ul>
          {places.length > 1 && (
            <>
              <p className="split-label">{t('By warehouse', 'गोदाम अनुसार')}</p>
              <StackBar
                label={t('Stock value by warehouse', 'गोदाम अनुसार मौज्दात मूल्य')}
                parts={places.map(([w, v], i) => ({ key: w, label: w, value: v, cls: `p${i}` }))}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
