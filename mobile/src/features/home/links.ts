/*
 * The server writes links for the website (insight evidence, the bell, summary rows). This turns them into
 * the app's routes. Anything the app has no screen for returns null, and the caller shows it without a link.
 */
const REPORT_TABS = new Set(['profit', 'balance', 'cashflow', 'trial', 'receivables', 'payables', 'inventory', 'margins']);

export function appHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const [path, query = ''] = href.split('?');
  // React Native's URLSearchParams is incomplete, so read the query by hand.
  const params = new Map(query.split('&').filter(Boolean).map(kv => { const [k, v = ''] = kv.split('='); return [decodeURIComponent(k), decodeURIComponent(v)] as const; }));
  if (path === '/' || path === '') return '/';
  let m = path.match(/^\/documents\/([\w-]+)$/);
  if (m) return `/documents/${m[1]}`;
  m = path.match(/^\/contacts\/([\w-]+)$/);
  if (m) return `/contacts/${m[1]}`;
  if (path === '/contacts') return '/contacts';
  if (path === '/inventory') {
    const product = params.get('product');
    return product ? `/products/${product}` : '/stock';
  }
  if (path === '/reports') {
    const tab = params.get('tab') ?? 'profit';
    return REPORT_TABS.has(tab) ? `/reports/${tab}` : '/reports';
  }
  if (path === '/sales' || path === '/purchases') return '/bills';
  if (path === '/jobs') return '/jobs';
  if (path === '/insights') return '/insights';
  return null;
}
