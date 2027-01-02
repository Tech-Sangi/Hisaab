import { Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BookOpen,
  Boxes,
  ChevronDown,
  ClipboardList,
  CircleHelp,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings as SettingsIcon,
  ShoppingBag,
  Sparkles,
  Sun,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { send, type Me } from '../api';
import { useApp, useData } from '../context';
import { AssistantDialog, type AssistantStatus } from '../assistant';
import { Button, ErrorNotice } from '../components';
import { PageSkeleton, TopProgress } from '../progress';
import { Overview } from '../overview';
import { NotificationBell } from '../bell';
import { useLiveSync } from '../livesync';
import { NewButton } from '../quick-actions';
import { useKeyboardOpen } from './keyboard';
import { GO, MOD, useShortcuts } from '../keys';
import { CommandPalette, ShortcutSheet, type PaletteMode } from '../palette';
import {
  Accounting,
  CheckoutPage,
  Contacts,
  InsightsPage,
  Inventory,
  JobsPage,
  Reports,
  SearchPage,
  SettingsPage,
  Transactions,
  pages,
  prefetchRoute,
} from './routes';
import { Brand, Credit } from './auth';
import { PlanBanner, TrialCounter } from '../plan-banner';
import { client } from './queryClient';

/* Nepal's fiscal year starts on 1 Shrawan (mid-July), so BS 2083/84 runs from July 2026 to July 2027. */
const fiscalLabel = (bs: string, calendar: 'ad' | 'bs') => {
  const start = Number(bs.split('/')[0]) - 57;
  return calendar === 'bs' || !Number.isFinite(start) ? bs : `${start}/${String(start + 1).slice(-2)}`;
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const books = ['/accounting', '/reports', '/insights'];

const nav = [
  ['/', 'Overview', 'अवलोकन', LayoutDashboard],
  ['/sales', 'Sales', 'बिक्री', FileText],
  ['/jobs', 'Jobs', 'कामहरू', ClipboardList],
  ['/purchases', 'Purchases', 'खरिद', ShoppingBag],
  ['/contacts', 'Contacts', 'सम्पर्क', Users],
  ['/inventory', 'Inventory', 'मौज्दात', Boxes],
  ['/accounting', 'Accounting', 'लेखा', BookOpen],
  ['/reports', 'Reports', 'प्रतिवेदन', BarChart3],
  ['/insights', 'Insights', 'अन्तर्दृष्टि', Sparkles],
] as const;

/* Shown once to the Owner after the upgrade: where older entries without a warehouse were put. */
function WarehouseNotice() {
  const { me, t } = useApp();
  const cache = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () => send<Me>('/company/warehouse-notice/dismiss'),
    onSuccess: data => cache.setQueryData(['me'], data),
  });
  const notice = me.warehouse_notice;
  if (!notice) return null;
  return (
    <div className="notice info" role="status">
      <p>
        {t(
          `Older payments and expenses that didn't say where they happened were put in ${notice.warehouse}. You can move money with Move money between warehouses.`,
          `कहाँ भएको भनी नलेखिएका पुराना भुक्तानी र खर्चहरू ${notice.warehouse} मा राखिएका छन्। रकम सार्न “गोदामबीच रकम सार्नुहोस्” प्रयोग गर्नुहोस्।`,
        )}
      </p>
      <ErrorNotice error={dismiss.error} />
      <Button type="button" className="button quiet" busy={dismiss.isPending} onClick={() => dismiss.mutate()}>
        {t('Got it', 'बुझेँ')}
      </Button>
    </div>
  );
}

/** True at phone widths (the 640px breakpoint in style.css), so a control can be rendered in one place only. */
function usePhone() {
  const query = '(max-width: 640px)';
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setPhone(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return phone;
}

export function Shell() {
  const { me, t, language, setLanguage, calendar, setCalendar, theme, setTheme, warehouse, setWarehouse } = useApp();
  const [mobile, setMobile] = useState(false);
  const phone = usePhone();
  useKeyboardOpen();
  const [online, setOnline] = useState(navigator.onLine);
  // Picks up sales and payments made in the phone app (or by anyone else) without a reload.
  useLiveSync(me.tenant_id);
  const planCache = useQueryClient();
  useEffect(() => {
    // A write was refused because the plan ended or was paused: fetch the plan so the banner shows.
    const refresh = () => planCache.invalidateQueries({ queryKey: ['me'] });
    window.addEventListener('hisaab:plan-changed', refresh);
    return () => window.removeEventListener('hisaab:plan-changed', refresh);
  }, [planCache]);
  const [search, setSearch] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const closeRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [palette, setPalette] = useState<PaletteMode | null>(null);
  const [sheet, setSheet] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const assistantOn = useData<AssistantStatus>('/assistant/status').data?.enabled ?? false;
  const [heard, setHeard] = useState('');
  const firstPage = useRef(true);
  const moreRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    wasOpen.current = false;
    setMobile(false);
    window.scrollTo(0, 0);
    // After a move to another page, put keyboard and screen-reader focus on its heading and say
    // where they are. Not on the first load: focus starts at the top of the document there.
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      const heading = document.querySelector<HTMLElement>('#main h1');
      if (heading || ++tries > 40) {
        window.clearInterval(timer);
        if (!heading) return;
        // Leave focus alone if it is already in the page: a field that focuses itself, or the person got there first.
        const now = document.activeElement;
        if (now && now !== document.body && document.getElementById('main')?.contains(now)) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        setHeard(heading.textContent ?? '');
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [location.pathname]);
  useEffect(() => {
    if (mobile) {
      wasOpen.current = true;
      closeRef.current?.focus();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setMobile(false);
        if (e.key !== 'Tab') return;
        const items = [
          ...document.querySelectorAll<HTMLElement>('.sidebar.mobile-open a, .sidebar.mobile-open button'),
        ];
        if (!items.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      moreRef.current?.focus();
    }
  }, [mobile]);
  useEffect(() => {
    const warm = () => Object.values(pages).forEach(load => load().catch(() => undefined));
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = idle ? idle(warm) : window.setTimeout(warm, 1500);
    return () => {
      if (!idle) window.clearTimeout(id);
    };
  }, []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const finance = ['Owner', 'Accountant', 'Viewer'].includes(me.role);
  const allowed = nav.filter(
    ([path]) =>
      finance ||
      ![
        '/',
        '/accounting',
        '/reports',
        '/insights',
        ...(me.role === 'Warehouse' ? ['/sales', '/jobs', '/contacts'] : ['/purchases']),
      ].includes(path),
  );
  // Pages outside a role's menu send people to their own start page instead of a refusal.
  const home = finance ? '/' : me.role === 'Warehouse' ? '/inventory' : '/sales';
  const may = (path: string) => path === '/settings' || allowed.some(([p]) => p === path);
  useShortcuts({
    palette: () => setPalette(p => (p ? null : 'all')),
    sheet: () => setSheet(true),
    search: () => {
      setMobile(false);
      searchRef.current?.focus();
      searchRef.current?.select();
    },
    create: () => {
      if (me.document_kinds.length) setPalette('new');
    },
    assistant: assistantOn ? () => setAssistant(true) : undefined,
    language: () => setLanguage(language === 'en' ? 'ne' : 'en'),
    go: path => navigate(path),
    allowed: may,
  });
  const palettePages = [
    ...allowed.map(([path, en, ne]) => ({ path, en, ne, keys: GO.find(g => g.path === path)?.keys })),
    { path: '/settings', en: 'Settings', ne: 'सेटिङ', keys: 'g t' },
  ];
  const guard = (path: string, element: ReactElement) =>
    allowed.some(([p]) => p === path) ? element : <Navigate to={home} replace />;
  const tabs = allowed
    .filter(([path]) => ['/', '/sales', '/purchases', '/contacts', '/inventory'].includes(path))
    .slice(0, 4);
  const displayTools = (
    <>
      <button
        className="small-button"
        onClick={() => setCalendar(calendar === 'ad' ? 'bs' : 'ad')}
        aria-label={t(
          `Switch calendar, now ${calendar === 'ad' ? 'AD' : 'BS'}`,
          `पात्रो बदल्नुहोस्, अहिले ${calendar === 'ad' ? 'ई.सं.' : 'बि.सं.'}`,
        )}
      >
        {calendar.toUpperCase()} <ChevronDown size={12} />
      </button>
      <button
        className="small-button theme-button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={
          theme === 'dark'
            ? t('Switch to light mode', 'उज्यालो मोडमा जानुहोस्')
            : t('Switch to dark mode', 'अँध्यारो मोडमा जानुहोस्')
        }
        title={theme === 'dark' ? t('Light mode', 'उज्यालो मोड') : t('Dark mode', 'अँध्यारो मोड')}
      >
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      <button
        className="language-button"
        aria-keyshortcuts="Alt+L"
        lang={language === 'en' ? 'ne' : 'en'}
        onClick={() => setLanguage(language === 'en' ? 'ne' : 'en')}
      >
        {language === 'en' ? 'नेपाली' : 'English'}
      </button>
    </>
  );
  const warehousePicker = me.warehouses.length > 1 && !me.warehouse_id && (
    <select
      className="warehouse-select"
      aria-label={t('Viewing warehouse', 'हेरिरहेको गोदाम')}
      value={warehouse}
      onChange={e => setWarehouse(e.target.value)}
    >
      <option value="">{t('All warehouses', 'सबै गोदाम')}</option>
      {me.warehouses.map(w => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  );
  return (
    <div className="app-shell">
      <TopProgress />
      <p className="sr-only" role="status" aria-live="polite">
        {heard}
      </p>
      <CommandPalette
        open={palette !== null}
        mode={palette ?? 'all'}
        onClose={() => setPalette(null)}
        pages={palettePages}
        onSheet={() => setSheet(true)}
        onAssistant={assistantOn ? () => setAssistant(true) : undefined}
      />
      <ShortcutSheet open={sheet} onClose={() => setSheet(false)} allowed={may} />
      <AssistantDialog open={assistant} onClose={() => setAssistant(false)} />
      <a className="skip-link" href="#main">
        {t('Skip to content', 'मुख्य सामग्रीमा जानुहोस्')}
      </a>
      <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            ref={closeRef}
            className="icon-button mobile-only"
            aria-label={t('Close navigation', 'मेनु बन्द गर्नुहोस्')}
            onClick={() => setMobile(false)}
          >
            <X size={20} />
          </button>
        </div>
        <Link
          className="workspace"
          to="/settings?tab=company"
          onClick={() => setMobile(false)}
          title={t('Company settings', 'कम्पनी सेटिङ')}
        >
          <div className="workspace-avatar" aria-hidden="true">
            {initials(me.company.name)}
          </div>
          <div>
            <strong>{me.company.name}</strong>
            <span>{t('Company settings', 'कम्पनी सेटिङ')}</span>
          </div>
        </Link>
        <nav aria-label={t('Main navigation', 'मुख्य नेभिगेसन')}>
          {[
            [t('Menu', 'मेनु'), allowed.filter(([p]) => !books.includes(p))],
            [t('Books', 'लेखा'), allowed.filter(([p]) => books.includes(p))],
          ].map(
            ([label, items]) =>
              (items as typeof allowed).length > 0 && (
                <div className="nav-group" key={label as string}>
                  <p className="nav-group-label">{label as string}</p>
                  {(items as typeof allowed).map(([path, en, ne, Icon]) => (
                    <NavLink
                      key={path}
                      to={path}
                      end={path === '/'}
                      onMouseEnter={() => prefetchRoute(path)}
                      onFocus={() => prefetchRoute(path)}
                      onTouchStart={() => prefetchRoute(path)}
                    >
                      <Icon size={19} strokeWidth={1.8} />
                      <span>{t(en, ne)}</span>
                      {path === '/insights' && <span className="nav-label">AI</span>}
                    </NavLink>
                  ))}
                </div>
              ),
          )}
        </nav>
        <div className="drawer-display mobile-only" role="group" aria-label={t('Display', 'देखावट')}>
          {displayTools}
        </div>
        <div className="sidebar-bottom">
          <TrialCounter />
          <Link to="/settings">
            <SettingsIcon size={19} />
            {t('Settings', 'सेटिङ')}
          </Link>
          <Link to="/settings?tab=help">
            <CircleHelp size={19} />
            {t('Help & getting started', 'सहयोग र सुरुवात')}
          </Link>
          <button type="button" className="sidebar-keys" aria-keyshortcuts="Shift+Slash" onClick={() => setSheet(true)}>
            <kbd aria-hidden="true">?</kbd>
            {t('Keyboard shortcuts', 'किबोर्ड सर्टकट')}
          </button>
          <div className="user-profile">
            <span className="avatar">
              {me.name
                .split(' ')
                .map(x => x[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div>
              <strong>{me.name}</strong>
              <small>{me.role}</small>
            </div>
            <button
              className="icon-button"
              aria-label={t('Sign out', 'साइन आउट')}
              onClick={async () => {
                await send('/auth/logout');
                client.clear();
                window.location.assign('/');
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {!mobile && (
        <nav className="tab-bar" aria-label={t('Quick navigation', 'छिटो नेभिगेसन')}>
          {tabs.map(([path, en, ne, Icon], i) => [
            i === 2 && <NewButton key="new" />,
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              onMouseEnter={() => prefetchRoute(path)}
              onFocus={() => prefetchRoute(path)}
              onTouchStart={() => prefetchRoute(path)}
            >
              <Icon size={21} strokeWidth={1.7} />
              <span>{t(en, ne)}</span>
            </NavLink>,
          ])}
          <button ref={moreRef} type="button" aria-haspopup="dialog" onClick={() => setMobile(true)}>
            <Menu size={21} strokeWidth={1.7} />
            <span>{t('More', 'थप')}</span>
          </button>
        </nav>
      )}
      {mobile && (
        <button
          className="mobile-backdrop"
          aria-label={t('Close menu', 'मेनु बन्द गर्नुहोस्')}
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <Link to="/" className="topbar-mark mobile-only" aria-label={t('Hisaab home', 'Hisaab गृहपृष्ठ')}>
            <img src="/hisaab.svg" alt="" width="32" height="32" />
          </Link>
          <form
            className="global-search"
            onSubmit={e => {
              e.preventDefault();
              if (search.trim()) navigate(`/search?q=${encodeURIComponent(search)}`);
            }}
          >
            <Search size={18} />
            <input
              ref={searchRef}
              aria-label={t('Search customers, products, invoices', 'ग्राहक, वस्तु वा बीजक खोज्नुहोस्')}
              aria-keyshortcuts="/"
              placeholder={t('Search customers, products, invoices…', 'ग्राहक, वस्तु वा बीजक खोज्नुहोस्…')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <button
              type="button"
              className="palette-hint"
              aria-keyshortcuts={MOD === '⌘' ? 'Meta+K' : 'Control+K'}
              title={t('Find anything or run a command', 'जुनसुकै कुरा खोज्नुहोस् वा काम चलाउनुहोस्')}
              onClick={() => setPalette('all')}
            >
              <kbd>{MOD}</kbd>
              <kbd>K</kbd>
              <span className="sr-only">{t('Open command palette', 'आदेश प्यालेट खोल्नुहोस्')}</span>
            </button>
          </form>
          <div className="topbar-tools">
            {!phone && warehousePicker}
            {me.warehouse_id && (
              <span className="warehouse-label" title={t('The warehouse you work in', 'तपाईं काम गर्ने गोदाम')}>
                {me.warehouses.find(w => w.id === me.warehouse_id)?.name}
              </span>
            )}
            <span
              className="fiscal-label"
              title={t(
                'Fiscal year runs from 1 Shrawan to the end of Asar (mid-July to mid-July)',
                'आर्थिक वर्ष साउन 1 देखि असार मसान्तसम्म',
              )}
            >
              {t('FY', 'आ.व.')} {fiscalLabel(me.calendar.fiscal_year, calendar)}
            </span>
            <span className="display-tools">{displayTools}</span>
            <NotificationBell />
            <Link
              className="avatar small"
              to="/settings?tab=account"
              aria-label={`${initials(me.name)}, ${t(`my account: ${me.name}`, `मेरो खाता: ${me.name}`)}`}
              title={me.name}
            >
              {initials(me.name)}
            </Link>
          </div>
        </header>
        {phone && warehousePicker && <div className="mobile-warehouse">{warehousePicker}</div>}
        {!online && (
          <div className="connection-banner" role="status">
            <WifiOff size={16} />
            {t(
              'You are offline. Drafts are preserved; reconnect to post transactions. Cached figures may be outdated.',
              'इन्टरनेट छैन। मस्यौदा सुरक्षित छ; कारोबार प्रविष्ट गर्न पुनः जडान गर्नुहोस्। तथ्याङ्क पुरानो हुन सक्छ।',
            )}
          </div>
        )}
        <main id="main" className="main-content">
          <WarehouseNotice />
          <PlanBanner />
          <Suspense fallback={<PageSkeleton />}>
            <div className="route-view" key={location.pathname}>
              <Routes>
                <Route
                  path="/"
                  element={
                    finance ? <Overview /> : <Navigate to={me.role === 'Warehouse' ? '/inventory' : '/sales'} replace />
                  }
                />
                <Route path="/sales" element={guard('/sales', <Transactions area="sales" />)} />
                <Route path="/purchases" element={guard('/purchases', <Transactions area="purchases" />)} />
                <Route path="/new/:kind" element={<Transactions area="editor" />} />
                <Route path="/documents/:id" element={<Transactions area="detail" />} />
                <Route path="/contacts/*" element={guard('/contacts', <Contacts />)} />
                <Route path="/jobs" element={guard('/jobs', <JobsPage />)} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/accounting" element={guard('/accounting', <Accounting />)} />
                <Route path="/reports" element={guard('/reports', <Reports />)} />
                <Route path="/insights" element={guard('/insights', <InsightsPage />)} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/billing/checkout" element={<CheckoutPage />} />
                <Route
                  path="*"
                  element={
                    <div className="empty">
                      <h1>Page not found</h1>
                      <Link to="/">Return to your overview</Link>
                    </div>
                  }
                />
              </Routes>
            </div>
          </Suspense>
          <footer className="app-footer">
            <span>
              Hisaab <span className="footer-divider">/</span> {t('Your business, in balance.', 'व्यवसायको स्पष्ट हिसाब।')}
            </span>
            <span>{t('Nepal time', 'नेपाल समय')} (UTC+05:45)</span>
            <Credit />
          </footer>
        </main>
      </div>
    </div>
  );
}
