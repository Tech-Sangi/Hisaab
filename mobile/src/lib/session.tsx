import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, useColorScheme } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { API_URL, api, ApiError, onSessionExpired, send, setToken, setViewingWarehouse, type Me } from './api';
import { humanProof } from './humancheck';
import { getPref, loadToken, saveToken, setPref } from './storage';
import { forgetSavedData } from './cache';
import { dark, light, type Palette } from '../ui/theme';

export type Language = 'en' | 'ne';
export type Calendar = 'ad' | 'bs';
export type ThemeChoice = 'light' | 'dark' | 'system';
export type GoogleSignup = { ticket: string; verifier: string; email: string; name: string };
export type GoogleDetails = { company: string; name: string; pan: string; phone: string; address: string; vat_registered: boolean; cash_opening: string; bank_opening: string };

/* The server signs the ticket; the app only reads its email and name to show them. */
function ticketPerson(ticket: string): { email: string; name: string } {
  try {
    const body = ticket.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(body + '='.repeat((4 - (body.length % 4)) % 4)), c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return { email: String(data.email ?? ''), name: String(data.name ?? '') };
  } catch {
    return { email: '', name: '' };
  }
}

type Session = {
  status: 'starting' | 'signed-out' | 'signed-in';
  me: Me | null;
  expired: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /* Opens Google in an in-app browser. Resolves false when the person closes it without signing in, and
     'new' when the Google email has no company yet: googleSignup then holds what onboarding needs. */
  signInWithGoogle: () => Promise<boolean | 'new'>;
  googleSignup: GoogleSignup | null;
  finishGoogleSignup: (details: GoogleDetails) => Promise<void>;
  /* Self sign-up is two steps: register emails a 6-digit code (returns how many minutes it works), confirmSignup sends it back. */
  register: (data: { company: string; name: string; email: string; password: string }) => Promise<number>;
  confirmSignup: (data: { company: string; name: string; email: string; password: string }, code: string) => Promise<void>;
  /* True right after this phone created a company, until the welcome screen is dismissed. */
  fresh: boolean; clearFresh: () => void;
  signOut: () => Promise<void>;
  forget: () => Promise<void>;
  language: Language; setLanguage: (v: Language) => void;
  calendar: Calendar; setCalendar: (v: Calendar) => void;
  themeChoice: ThemeChoice; setTheme: (v: ThemeChoice) => void;
  colors: Palette; scheme: 'light' | 'dark';
  warehouse: string; setWarehouse: (id: string) => void;
  t: (english: string, nepali?: string) => string;
};

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const device = useColorScheme();
  const [ready, setReady] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [expired, setExpired] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [googleSignup, setGoogleSignup] = useState<GoogleSignup | null>(null);
  const [language, setLanguageState] = useState<Language>('en');
  const [calendar, setCalendarState] = useState<Calendar>('ad');
  const [themeChoice, setThemeState] = useState<ThemeChoice>('system');
  const [chosen, setChosen] = useState('');

  useEffect(() => {
    (async () => {
      const [token, lang, cal, theme] = await Promise.all([loadToken(), getPref('language'), getPref('calendar'), getPref('theme')]);
      if (lang === 'ne') setLanguageState('ne');
      if (cal === 'bs') setCalendarState('bs');
      if (theme === 'light' || theme === 'dark') setThemeState(theme);
      setToken(token);
      setHasToken(!!token);
      setReady(true);
    })();
  }, []);

  const meQuery = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), enabled: ready && hasToken, retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2, staleTime: 5 * 60_000 });
  const me = hasToken ? meQuery.data ?? null : null;

  // A token the server no longer accepts (signed out elsewhere, password changed, account deactivated).
  const endLocal = useCallback(async (wasExpired: boolean) => {
    setToken(null);
    await saveToken(null);
    setHasToken(false);
    setExpired(wasExpired);
    cache.clear();
    await forgetSavedData();
  }, [cache]);
  useEffect(() => { onSessionExpired(() => { endLocal(true); }); return () => onSessionExpired(null); }, [endLocal]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a 401 ends the session: clears the cache and saved data, not just state
  useEffect(() => { if (meQuery.error instanceof ApiError && meQuery.error.status === 401) endLocal(true); }, [meQuery.error, endLocal]);

  // Warehouse being viewed. Staff are held to their own by the server, so they never choose.
  const storeKey = me ? 'warehouse.' + me.id : '';
  useEffect(() => { if (storeKey) getPref(storeKey).then(v => setChosen(v ?? '')); }, [storeKey]);
  const warehouse = !me || me.warehouse_id || !me.warehouses.some(w => w.id === chosen) ? '' : chosen;
  setViewingWarehouse(warehouse);
  const setWarehouse = useCallback((id: string) => {
    if (!me || id === warehouse) return;
    setViewingWarehouse(id);
    setPref(storeKey, id || null);
    cache.removeQueries({ predicate: q => q.queryKey[0] !== 'me' });
    setChosen(id);
  }, [me, warehouse, storeKey, cache]);

  const begin = useCallback(async (data: Me) => {
    const token = data.session_token;
    if (!token) throw new ApiError(500, 'This Hisaab server doesn\'t support the phone app yet, so you can\'t sign in here. Sign in on the website for now, or ask whoever runs your Hisaab server to update it.');
    setToken(token);
    await saveToken(token);
    const { session_token: _drop, ...rest } = data;
    cache.clear();
    cache.setQueryData(['me'], rest);
    setExpired(false);
    setHasToken(true);
  }, [cache]);

  const signIn = useCallback(async (email: string, password: string) => {
    const proof = await humanProof();
    await begin(await send<Me>('/auth/login', { email: email.trim(), password }, proof));
  }, [begin]);
  const signInWithGoogle = useCallback(async () => {
    // PKCE: only this app knows the verifier, so the code Google's round trip hands back is useless to anyone else.
    const verifier = base64url(Crypto.getRandomBytes(48));
    const challenge = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const result = await WebBrowser.openAuthSessionAsync(
      `${API_URL}/api/v1/auth/google/start?client=mobile&challenge=${encodeURIComponent(challenge)}`, 'hisaab://google');
    if (result.type !== 'success') return false;
    const query = new URLSearchParams(result.url.split('?')[1] || '');
    const reason = query.get('error');
    if (reason) throw new ApiError(401, googleProblem(reason));
    const ticket = query.get('onboard');
    if (ticket) {
      setGoogleSignup({ ticket, verifier, ...ticketPerson(ticket) });
      return 'new' as const;
    }
    await begin(await send<Me>('/auth/google/exchange', { code: query.get('code') || '', verifier }));
    return true;
  }, [begin]);
  const finishGoogleSignup = useCallback(async (details: GoogleDetails) => {
    if (!googleSignup) throw new ApiError(401, 'This Google sign-in has expired. Start again with Continue with Google.');
    setFresh(true);
    try {
      await begin(await send<Me>('/auth/google/onboard', { ...details, ticket: googleSignup.ticket, verifier: googleSignup.verifier }));
      setGoogleSignup(null);
    } catch (e) { setFresh(false); throw e; }
  }, [begin, googleSignup]);
  const register = useCallback(async (data: { company: string; name: string; email: string; password: string }) => {
    const proof = await humanProof();
    return (await send<{ minutes: number }>('/auth/register', { ...data, email: data.email.trim() }, proof)).minutes;
  }, []);
  // The code goes back with the details from the first step, so the account is made from what this screen holds.
  const confirmSignup = useCallback(async (data: { company: string; name: string; email: string; password: string }, code: string) => {
    setFresh(true);
    try { await begin(await send<Me>('/auth/register/confirm', { ...data, email: data.email.trim(), code: code.trim() })); } catch (e) { setFresh(false); throw e; }
  }, [begin]);
  const signOut = useCallback(async () => {
    await send('/auth/logout').catch(() => undefined);
    await endLocal(false);
  }, [endLocal]);

  const scheme: 'light' | 'dark' = themeChoice === 'system' ? (device === 'dark' ? 'dark' : 'light') : themeChoice;
  const value = useMemo<Session>(() => ({
    status: !ready || (hasToken && meQuery.isPending) ? 'starting' : me ? 'signed-in' : 'signed-out',
    me, expired, signIn, signInWithGoogle, googleSignup, finishGoogleSignup, register, confirmSignup, fresh, clearFresh: () => setFresh(false), signOut, forget: () => endLocal(false),
    language, setLanguage: v => { setLanguageState(v); setPref('language', v); },
    calendar, setCalendar: v => { setCalendarState(v); setPref('calendar', v); },
    themeChoice, setTheme: v => { setThemeState(v); setPref('theme', v); },
    colors: scheme === 'dark' ? dark : light, scheme,
    warehouse, setWarehouse,
    t: (en, ne) => language === 'ne' && ne ? ne : en,
  }), [ready, hasToken, meQuery.isPending, me, expired, signIn, signInWithGoogle, googleSignup, finishGoogleSignup, register, confirmSignup, fresh, signOut, endLocal, language, calendar, themeChoice, scheme, warehouse, setWarehouse]);
  // A start-up failure that isn't "signed out" (no connection) is shown by the root layout from meQuery.
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}

/* Inside the signed-in app: `me` is always present. */
export function useApp() {
  const session = useSession();
  if (!session.me) throw new Error('Not signed in');
  return session as Session & { me: Me };
}

export const useT = () => useSession().t;
export const useColors = () => useSession().colors;

/** True when the Owner turned on Advanced accounting; simple screens are the default. */
export function useAdvanced() { return useApp().me.company.advanced_accounting === true; }

/* Company data is keyed by company, path and warehouse, like the website, so switching warehouse or
   company never shows another's figures. */
export function useData<T>(path: string, enabled = true) {
  const { me, warehouse } = useApp();
  return useQuery({ queryKey: [me.tenant_id, path, warehouse], queryFn: () => api<T>(path), enabled });
}

/* After a save: refresh everything shown for the company (a sale changes stock, balances and reports). */
export async function refreshCompany(cache: QueryClient, tenant: string) {
  await cache.cancelQueries({ queryKey: [tenant] });
  return cache.invalidateQueries({ queryKey: [tenant] });
}

/*
 * Live sync with the website and other phones. The server bumps a per-company counter on every
 * change (GET /changes). While the app is open it checks every 20 seconds and whenever it returns to
 * the foreground; when the number moves, everything on screen refetches.
 */
export function useLiveSync(intervalMs = 20_000) {
  const { me } = useApp();
  const cache = useQueryClient();
  const last = useRef<number | null>(null);
  const tenant = me.tenant_id;
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const { version } = await api<{ version: number }>('/changes');
        if (last.current !== null && version !== last.current) {
          await refreshCompany(cache, tenant);
          cache.invalidateQueries({ queryKey: ['me'] });
        }
        last.current = version;
      } catch { /* offline: try again next time */ }
    };
    const loop = async () => { await check(); if (!stopped) timer = setTimeout(loop, intervalMs); };
    loop();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { stopped = true; if (timer) clearTimeout(timer); sub.remove(); };
  }, [cache, tenant, intervalMs]);
  // Our own saves also move the counter; remember the new value so they don't trigger a second refresh.
  return useCallback(async () => {
    try { last.current = (await api<{ version: number }>('/changes')).version; } catch { /* ignore */ }
  }, []);
}

function base64url(bytes: Uint8Array) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (i + 1 < bytes.length ? chars[(n >> 6) & 63] : '') + (i + 2 < bytes.length ? chars[n & 63] : '');
  }
  return out;
}

/* The reasons the server sends back when Google sign-in doesn't sign anyone in. */
function googleProblem(reason: string) {
  const messages: Record<string, string> = {
    no_account: 'There is no Hisaab account for that Google email. Ask your company Owner to add you, or sign in with your password.',
    inactive: 'That account has been turned off. Ask your company Owner to turn it back on.',
    unverified: 'Google hasn’t verified that email address, so it can’t be used to sign in.',
    cancelled: 'Google sign-in was cancelled.',
    expired: 'That Google sign-in took too long. Try again.',
    busy: 'Too many attempts. Try again in 15 minutes.',
  };
  return messages[reason] ?? 'Google sign-in didn’t work. Try again, or sign in with your password.';
}
