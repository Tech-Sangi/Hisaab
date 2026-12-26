import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api, ApiError, type AuthOptions } from '../../lib/api';
import { prepareHumanCheck } from '../../lib/humancheck';
import { useSession } from '../../lib/session';

/* What the signed-out screens do, kept apart from how they look, so every design shares one tested behaviour. */

export function useAuthOptions() {
  return useQuery({ queryKey: ['auth-options'], queryFn: () => api<AuthOptions>('/auth/options'), staleTime: Infinity });
}

function buzz() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}

export function useSignInForm() {
  const { signIn, signInWithGoogle, t } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Counts failed attempts; a design shakes the form each time it goes up.
  const [failures, setFailures] = useState(0);
  useEffect(() => { prepareHumanCheck().catch(() => undefined); }, []);

  function fail(e: unknown) { setError(e); setFailures(n => n + 1); buzz(); }

  async function submit() {
    if (!email.trim() || !password) { fail(new Error(t('Enter your email and password.', 'इमेल र पासवर्ड लेख्नुहोस्।'))); return; }
    setBusy(true); setError(null);
    try { await signIn(email, password); }
    catch (e) {
      setBusy(false);
      fail(e instanceof ApiError && e.status === 428 ? new Error(t('The security check expired. Tap Sign in again.', 'सुरक्षा जाँचको समय सकियो। फेरि साइन इन थिच्नुहोस्।')) : e);
    }
  }
  const [googleBusy, setGoogleBusy] = useState(false);
  async function google() {
    setGoogleBusy(true); setError(null);
    try { if ((await signInWithGoogle()) === 'new') router.push('/google-welcome'); }
    catch (e) { fail(e); }
    finally { setGoogleBusy(false); }
  }
  return { email, setEmail, password, setPassword, busy, error, failures, submit, google, googleBusy };
}

export type SignUpKey = 'company' | 'name' | 'email' | 'password';

export function useSignUpForm() {
  const { register, confirmSignup, t } = useSession();
  const [form, setForm] = useState<Record<SignUpKey, string>>({ company: '', name: '', email: '', password: '' });
  // Set once the code email is sent: how many minutes the code works. The form then asks for the code.
  const [sent, setSent] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const [shown, setShown] = useState<Partial<Record<SignUpKey, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [failures, setFailures] = useState(0);
  useEffect(() => { prepareHumanCheck().catch(() => undefined); }, []);
  const set = (k: SignUpKey) => (v: string) => setForm(f => ({ ...f, [k]: v }));

  const problems: Record<SignUpKey, string> = {
    company: form.company.trim().length < 2 ? t('Enter your business name.', 'व्यवसायको नाम लेख्नुहोस्।') : '',
    name: form.name.trim().length < 2 ? t('Enter your name.', 'आफ्नो नाम लेख्नुहोस्।') : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? t('Enter an email like name@example.com.', 'name@example.com जस्तो इमेल लेख्नुहोस्।') : '',
    password: form.password.length < 12 ? t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर प्रयोग गर्नुहोस्।') : '',
  };
  const errorFor = (k: SignUpKey) => (shown[k] ? problems[k] : '');

  /* Shows the problems in these fields; true when they are all fine. Used per step and before sending. */
  function check(keys: SignUpKey[]) {
    setShown(s => ({ ...s, ...Object.fromEntries(keys.map(k => [k, true])) }));
    const ok = keys.every(k => !problems[k]);
    if (!ok) { setFailures(n => n + 1); buzz(); }
    return ok;
  }

  function fail(e: unknown) { setError(e); setFailures(n => n + 1); buzz(); }

  async function submit() {
    if (!check(['company', 'name', 'email', 'password'])) return;
    setBusy(true); setError(null);
    try { setSent(await register(form)); setResent(false); }
    catch (e) { fail(e); }
    finally { setBusy(false); }
  }
  async function resend() {
    setBusy(true); setError(null);
    try { setSent(await register(form)); setResent(true); setCode(''); }
    catch (e) { fail(e); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!/^\d{6}$/.test(code.trim())) { fail(new Error(t('Enter the 6 digits from the email.', 'इमेलमा आएका ६ अंक लेख्नुहोस्।'))); return; }
    setBusy(true); setError(null);
    try { await confirmSignup(form.email, code); }
    catch (e) { setBusy(false); fail(e); }
  }
  const changeEmail = () => { setSent(null); setCode(''); setError(null); };
  return { form, set, problems, errorFor, check, busy, error, failures, submit, sent, code, setCode, resent, resend, confirm, changeEmail };
}

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/* After Google sign-in with an email that has no company yet: the business's details and opening cash and bank. */
export function useGoogleWelcomeForm() {
  const { googleSignup, finishGoogleSignup, t } = useSession();
  const [form, setForm] = useState({ company: '', name: googleSignup?.name ?? '', pan: '', phone: '', address: '', cash_opening: '', bank_opening: '' });
  const [vat, setVat] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [failures, setFailures] = useState(0);
  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }));
  const money = (v: string) => (v.trim() && !MONEY.test(v.trim().replace(/,/g, '')) ? t('Enter an amount like 25000 or 25000.50.', '25000 वा 25000.50 जस्तो रकम लेख्नुहोस्।') : '');
  const problems = {
    company: form.company.trim().length < 2 ? t('Enter your business name.', 'व्यवसायको नाम लेख्नुहोस्।') : '',
    name: form.name.trim().length < 2 ? t('Enter your name.', 'आफ्नो नाम लेख्नुहोस्।') : '',
    pan: form.pan.trim() && !/^\d{9}$/.test(form.pan.trim()) ? t('A PAN has 9 digits.', 'PAN मा ९ अंक हुन्छ।') : '',
    cash_opening: money(form.cash_opening),
    bank_opening: money(form.bank_opening),
  };
  const errorFor = (k: keyof typeof problems) => (shown ? problems[k] : '');

  async function submit() {
    setShown(true);
    if (Object.values(problems).some(Boolean)) { setFailures(n => n + 1); buzz(); return; }
    setBusy(true); setError(null);
    const amount = (v: string) => v.trim().replace(/,/g, '') || '0';
    try {
      await finishGoogleSignup({
        company: form.company.trim(), name: form.name.trim(), pan: form.pan.trim(), phone: form.phone.trim(), address: form.address.trim(),
        vat_registered: vat, cash_opening: amount(form.cash_opening), bank_opening: amount(form.bank_opening),
      });
    } catch (e) { setBusy(false); setError(e); setFailures(n => n + 1); buzz(); }
  }
  return { email: googleSignup?.email ?? '', ready: !!googleSignup, form, set, vat, setVat, errorFor, busy, error, failures, submit };
}
