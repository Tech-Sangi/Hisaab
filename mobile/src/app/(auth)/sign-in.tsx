import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Link } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, type AuthOptions } from '../../lib/api';
import { prepareHumanCheck } from '../../lib/humancheck';
import { useSession } from '../../lib/session';
import { AuthFrame } from '../../ui/AuthFrame';
import { Button, ErrorNotice, Field, Notice, PasswordField, Txt, type InputRef } from '../../ui/kit';
import { space } from '../../ui/theme';

export default function SignIn() {
  const { signIn, expired, t, colors } = useSession();
  const options = useQuery({ queryKey: ['auth-options'], queryFn: () => api<AuthOptions>('/auth/options'), staleTime: Infinity });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const passwordRef = useRef<InputRef>(null);
  useEffect(() => { prepareHumanCheck().catch(() => undefined); }, []);

  async function submit() {
    if (!email.trim() || !password) { setError(new Error(t('Enter your email and password.', 'इमेल र पासवर्ड लेख्नुहोस्।'))); return; }
    setBusy(true); setError(null);
    try { await signIn(email, password); }
    catch (e) { setError(e instanceof ApiError && e.status === 428 ? new Error(t('The security check expired. Tap Sign in again.', 'सुरक्षा जाँचको समय सकियो। फेरि साइन इन थिच्नुहोस्।')) : e); setBusy(false); }
  }

  return <AuthFrame title={t('Sign in to your books', 'आफ्नो खातामा साइन इन गर्नुहोस्')} lede={t('The same account you use on the Hisaab website. Everything you enter here shows there, and the other way round.', 'Hisaab वेबसाइटमा प्रयोग गर्ने खाता नै। यहाँ लेखेको वेबसाइटमा देखिन्छ, वेबसाइटमा लेखेको यहाँ।')}>
    {expired && <Notice tone="warning">{t('You were signed out, for example after a password change. Sign in again.', 'तपाईं साइन आउट हुनुभयो, जस्तै पासवर्ड परिवर्तनपछि। फेरि साइन इन गर्नुहोस्।')}</Notice>}
    {options.data?.demo_mode && <Notice>{t('Demo company: owner@hisaab.demo / Hisaab-demo-2026!', 'डेमो कम्पनी: owner@hisaab.demo / Hisaab-demo-2026!')}</Notice>}
    <Field testID="sign-in-email" label={t('Email', 'इमेल')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" autoCorrect={false} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()}/>
    <PasswordField testID="sign-in-password" ref={passwordRef} label={t('Password', 'पासवर्ड')} value={password} onChangeText={setPassword} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}/>
    <ErrorNotice error={error}/>
    <Button title={busy ? t('Signing in…', 'साइन इन हुँदैछ…') : t('Sign in', 'साइन इन')} busy={busy} onPress={submit}/>
    <Link href="/forgot" asChild><Button variant="ghost" title={t('Forgot password?', 'पासवर्ड बिर्सनुभयो?')}/></Link>
    <View style={{ height: 1, backgroundColor: colors.rule2, marginVertical: space.sm }}/>
    {options.data?.registration_enabled
      ? <View style={{ gap: space.sm }}>
          <Txt color={colors.muted} center>{t('New to Hisaab?', 'Hisaab मा नयाँ हुनुहुन्छ?')}</Txt>
          <Link href="/sign-up" asChild><Button variant="quiet" title={t('Create a company account', 'कम्पनी खाता बनाउनुहोस्')}/></Link>
        </View>
      : options.data && <Txt size="small" color={colors.muted} center>{t('New staff accounts are added by your company Owner from Settings → Team.', 'नयाँ कर्मचारीको खाता कम्पनीका मालिकले सेटिङ → टिमबाट थप्नुहुन्छ।')}</Txt>}
  </AuthFrame>;
}
