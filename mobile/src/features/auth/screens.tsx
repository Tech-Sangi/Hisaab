import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { API_URL } from '../../lib/api';
import { useSession } from '../../lib/session';
import { Button, ErrorNotice, Field, Notice, PasswordField, SwitchRow, Txt, type InputRef } from '../../ui/kit';
import { Logo } from '../../ui/Logo';
import { space } from '../../ui/theme';
import { useAuthOptions, useGoogleWelcomeForm, useSignInForm, useSignUpForm, type SignUpKey } from './forms';
import { LanguagePill, useReveal, useShake, useStagger } from './motion';

/*
 * The signed-out screens, built like the phone's own setup screens: plain ledger paper, a large title and one
 * question at a time, so a shopkeeper gets in without reading much. The Hisaab mark settles in and the content
 * rises after it; sign-up walks through three short pages with a progress bar. Motion lives in ./motion.
 */

/* Back to sign-in: the screen we came from when there is one, so the stack doesn't grow. */
export function toSignIn() {
  if (router.canGoBack()) router.back(); else router.replace('/sign-in');
}

export function Page({ children, onBack, footer }: { children: React.ReactNode; onBack?: () => void; footer?: React.ReactNode }) {
  const { colors, t } = useSession();
  const insets = useSafeAreaInsets();
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
      {onBack ? <Pressable accessibilityRole="button" accessibilityLabel={t('Back', 'पछाडि')} onPress={onBack} hitSlop={8}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: -space.sm, backgroundColor: pressed ? colors.paper3 : 'transparent' })}>
        <ChevronLeft color={colors.link} size={28}/>
      </Pressable> : <View/>}
      <LanguagePill/>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
      {children}
      {footer ? <View style={{ flex: 1, justifyContent: 'flex-end', gap: space.sm }}>{footer}</View> : null}
    </ScrollView>
  </KeyboardAvoidingView>;
}

/* The Hisaab mark drops in with a small overshoot, then the rest follows. */
function Mark() {
  const v = useReveal(80, 640);
  return <Animated.View style={{ alignSelf: 'flex-start', opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.5, 1.08, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '0deg'] }) }] }}>
    <Logo size={64}/>
  </Animated.View>;
}

export function SignIn() {
  const { t, colors, expired } = useSession();
  const options = useAuthOptions();
  const f = useSignInForm();
  const shake = useShake(f.failures);
  const items = useStagger(5, { delay: 280, step: 70 });
  const passwordRef = useRef<InputRef>(null);
  return <Page footer={options.data?.registration_enabled
    ? <Animated.View style={[{ gap: space.sm }, items[4]]}>
        <Txt color={colors.muted} center>{t('New to Hisaab?', 'Hisaab मा नयाँ हुनुहुन्छ?')}</Txt>
        <Button onPress={() => router.push('/sign-up')} variant="quiet" title={t('Create a company account', 'कम्पनी खाता बनाउनुहोस्')}/>
      </Animated.View>
    : options.data ? <Txt size="small" color={colors.muted} center>{t('New staff accounts are added by your company Owner from Settings → Team.', 'नयाँ कर्मचारीको खाता कम्पनीका मालिकले सेटिङ → टिमबाट थप्नुहुन्छ।')}</Txt> : null}>
    <Mark/>
    <Animated.View style={[{ gap: space.sm }, items[0]]}>
      <Txt size="display" weight="heavy" accessibilityRole="header" style={{ fontSize: 34, lineHeight: 41 }}>{t('Sign in', 'साइन इन')}</Txt>
      <Txt color={colors.muted}>{t('Use your Hisaab website account. Bills you make here show on the website too.', 'Hisaab वेबसाइटकै खाता प्रयोग गर्नुहोस्। यहाँ बनाएका बिल वेबसाइटमा पनि देखिन्छन्।')}</Txt>
    </Animated.View>
    {expired && <Notice tone="warning">{t('You were signed out, for example after a password change. Sign in again.', 'तपाईं साइन आउट हुनुभयो, जस्तै पासवर्ड परिवर्तनपछि। फेरि साइन इन गर्नुहोस्।')}</Notice>}
    {options.data?.demo_mode && <Notice>{t('Demo company: owner@hisaab.demo / Hisaab-demo-2026!', 'डेमो कम्पनी: owner@hisaab.demo / Hisaab-demo-2026!')}</Notice>}
    <Animated.View style={[{ gap: space.lg }, shake]}>
      <Animated.View style={items[1]}><Field testID="sign-in-email" label={t('Email', 'इमेल')} value={f.email} onChangeText={f.setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" autoCorrect={false} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()}/></Animated.View>
      <Animated.View style={items[2]}><PasswordField testID="sign-in-password" ref={passwordRef} label={t('Password', 'पासवर्ड')} value={f.password} onChangeText={f.setPassword} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={f.submit}/></Animated.View>
    </Animated.View>
    <ErrorNotice error={f.error}/>
    <Animated.View style={[{ gap: space.xs }, items[3]]}>
      <Button title={f.busy ? t('Signing in…', 'साइन इन हुँदैछ…') : t('Sign in', 'साइन इन')} busy={f.busy} onPress={f.submit}/>
      <Button onPress={() => router.push('/forgot')} variant="ghost" title={t('Forgot password?', 'पासवर्ड बिर्सनुभयो?')}/>
      {options.data?.google_enabled && <Button variant="quiet" busy={f.googleBusy} onPress={f.google}
        title={f.googleBusy ? t('Opening Google…', 'Google खोल्दै…') : t('Continue with Google', 'Google बाट जारी राख्नुहोस्')}/>}
    </Animated.View>
  </Page>;
}

/* Three segments that fill as you go; the current one grows in from the left. */
function Progress({ step, total }: { step: number; total: number }) {
  const { colors, t } = useSession();
  const v = useReveal(60, 480, step);
  return <View accessible accessibilityLabel={t(`Step ${step + 1} of ${total}`, `चरण ${step + 1}/${total}`)} style={{ flexDirection: 'row', gap: space.xs }}>
    {Array.from({ length: total }, (_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.paper3, overflow: 'hidden' }}>
      <Animated.View style={{ height: 5, backgroundColor: colors.forest, opacity: i <= step ? 1 : 0, transformOrigin: 'left', transform: [{ scaleX: i === step ? v : 1 }] }}/>
    </View>)}
  </View>;
}

export function SignUp() {
  const { t, colors } = useSession();
  const options = useAuthOptions();
  const f = useSignUpForm();
  const [step, setStep] = useState(0);
  const shake = useShake(f.failures);
  const page = useReveal(0, 420, step);
  const back = () => (step ? setStep(s => s - 1) : toSignIn());
  const codeShown = f.sent !== null;
  const changeEmail = f.changeEmail;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (codeShown) { changeEmail(); return true; }
      if (!step) return false;
      setStep(s => s - 1); return true;
    });
    return () => sub.remove();
  }, [step, codeShown, changeEmail]);

  if (options.data && !options.data.registration_enabled) {
    return <Page onBack={toSignIn}>
      <Txt size="display" weight="heavy" accessibilityRole="header">{t('Ask your Owner for an account', 'खाताका लागि मालिकलाई सोध्नुहोस्')}</Txt>
      <Txt color={colors.muted}>{t('New companies aren’t being created from the app right now. If your business already uses Hisaab, the Owner can add you from Settings → Team.', 'अहिले एपबाट नयाँ कम्पनी बनाइँदैन। तपाईंको व्यवसायले Hisaab प्रयोग गर्छ भने मालिकले सेटिङ → टिमबाट थप्न सक्नुहुन्छ।')}</Txt>
      <Button onPress={() => toSignIn()} title={t('Back to sign in', 'साइन इनमा फर्कनुहोस्')}/>
    </Page>;
  }

  if (f.sent !== null) {
    return <Page onBack={f.changeEmail} footer={<View style={{ gap: space.md }}>
      <ErrorNotice error={f.error}/>
      <Button title={f.busy ? t('Opening your company…', 'कम्पनी खोल्दै…') : t('Confirm and open', 'पुष्टि गरेर खोल्नुहोस्')} busy={f.busy} onPress={f.confirm}/>
      <Button variant="ghost" small title={t('Send a new code', 'नयाँ कोड पठाउनुहोस्')} onPress={f.resend} disabled={f.busy}/>
      <Button variant="ghost" small title={t('Use a different email', 'अर्को इमेल प्रयोग गर्नुहोस्')} onPress={f.changeEmail}/>
    </View>}>
      <View style={{ gap: space.sm }}>
        <Txt size="display" weight="heavy" accessibilityRole="header">{t('Check your email', 'इमेल हेर्नुहोस्')}</Txt>
        <Txt color={colors.muted}>{t(`We sent a 6-digit code to ${f.form.email.trim()}. Enter it to confirm your email and start your free trial. It works for ${f.sent} minutes.`, `${f.form.email.trim()} मा ६ अंकको कोड पठाइयो। इमेल पुष्टि गरेर निःशुल्क परीक्षण सुरु गर्न यो लेख्नुहोस्। यो ${f.sent} मिनेट चल्छ।`)}</Txt>
      </View>
      {f.resent && <Notice>{t('A new code is on its way. Only the newest code works.', 'नयाँ कोड पठाइयो। सबैभन्दा नयाँ कोड मात्र चल्छ।')}</Notice>}
      <Animated.View style={shake}>
        <Field label={t('6-digit code', '६ अंकको कोड')} value={f.code} onChangeText={f.setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus returnKeyType="go" onSubmitEditing={f.confirm}/>
      </Animated.View>
    </Page>;
  }

  const pages: { keys: SignUpKey[]; title: string; lede: string }[] = [
    { keys: ['company'], title: t('What is your business called?', 'तपाईंको व्यवसायको नाम के हो?'), lede: t('It is printed at the top of your bills. You can change it later.', 'यो बिलको माथि छापिन्छ। पछि बदल्न सकिन्छ।') },
    { keys: ['name', 'email'], title: t('Who is the Owner?', 'मालिक को हुनुहुन्छ?'), lede: t('That is you. You can add billing and accounts staff afterwards.', 'त्यो तपाईं हो। पछि बिलिङ र लेखा कर्मचारी थप्न सक्नुहुन्छ।') },
    { keys: ['password'], title: t('Choose a password', 'पासवर्ड छान्नुहोस्'), lede: t('The same email and password work on the Hisaab website.', 'यही इमेल र पासवर्ड Hisaab वेबसाइटमा पनि चल्छ।') },
  ];
  const current = pages[step];
  const last = step === pages.length - 1;
  const next = () => { if (f.check(current.keys)) setStep(s => s + 1); };

  return <Page onBack={back} footer={<View style={{ gap: space.md }}>
    {last && <Notice>{t('Hisaab keeps internal accounting records. It is not yet an IRD-approved VAT billing system.', 'Hisaab आन्तरिक लेखा राख्छ। यो अहिले IRD-स्वीकृत VAT बिलिङ प्रणाली होइन।')}</Notice>}
    <ErrorNotice error={f.error}/>
    <Button title={last ? (f.busy ? t('Creating…', 'बनाउँदै…') : t('Create account', 'खाता बनाउनुहोस्')) : t('Continue', 'जारी राख्नुहोस्')} busy={f.busy} onPress={last ? f.submit : next}/>
    {last
      ? <Button variant="ghost" small title={t('Read the privacy policy', 'गोपनीयता नीति पढ्नुहोस्')} onPress={() => Linking.openURL(`${API_URL}/privacy.html`)}/>
      : step === 0 ? <Button onPress={() => toSignIn()} variant="ghost" title={t('I already have an account', 'मेरो खाता पहिल्यै छ')}/> : null}
  </View>}>
    <Progress step={step} total={pages.length}/>
    <Animated.View style={[{ gap: space.xl }, { opacity: page, transform: [{ translateX: page.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
      <View style={{ gap: space.sm }}>
        <Txt size="display" weight="heavy" accessibilityRole="header">{current.title}</Txt>
        <Txt color={colors.muted}>{current.lede}</Txt>
      </View>
      <Animated.View style={[{ gap: space.lg }, shake]}>
        {step === 0 && <Field label={t('Business name', 'व्यवसायको नाम')} value={f.form.company} onChangeText={f.set('company')} placeholder={t('e.g. Shrestha Traders', 'जस्तै: श्रेष्ठ ट्रेडर्स')} autoCapitalize="words" autoFocus error={f.errorFor('company')} maxLength={180} returnKeyType="next" onSubmitEditing={next}/>}
        {step === 1 && <>
          <Field label={t('Your name', 'तपाईंको नाम')} value={f.form.name} onChangeText={f.set('name')} autoCapitalize="words" autoComplete="name" error={f.errorFor('name')} maxLength={120}/>
          <Field label={t('Email', 'इमेल')} value={f.form.email} onChangeText={f.set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} error={f.errorFor('email')} maxLength={254} returnKeyType="next" onSubmitEditing={next}/>
        </>}
        {step === 2 && <>
          <PasswordField label={t('Password', 'पासवर्ड')} value={f.form.password} onChangeText={f.set('password')} autoComplete="new-password" textContentType="newPassword" hint={t('At least 12 characters. A short sentence is easy to remember.', 'कम्तीमा १२ अक्षर। छोटो वाक्य सम्झन सजिलो हुन्छ।')} error={f.errorFor('password')} maxLength={128} returnKeyType="go" onSubmitEditing={f.submit}/>
          <Txt size="small" color={colors.muted}>{t('Creating an account means you accept how Hisaab handles your data, set out in the privacy policy.', 'खाता बनाउँदा Hisaab ले तपाईंको डेटा कसरी राख्छ भन्ने गोपनीयता नीति स्वीकार गर्नुहुन्छ।')}</Txt>
        </>}
      </Animated.View>
    </Animated.View>
  </Page>;
}

/* A Google email with no company yet: one page that opens the books, with today's cash and bank as opening balances. */
export function GoogleWelcome() {
  const { t, colors } = useSession();
  const f = useGoogleWelcomeForm();
  const shake = useShake(f.failures);
  if (!f.ready) {
    return <Page onBack={toSignIn}>
      <Txt size="display" weight="heavy" accessibilityRole="header">{t('Start again with Google', 'Google बाट फेरि सुरु गर्नुहोस्')}</Txt>
      <Txt color={colors.muted}>{t('Setting up a business needs a fresh Google sign-in. Go back and tap Continue with Google.', 'व्यवसाय खोल्न नयाँ Google साइन इन चाहिन्छ। पछाडि गएर Google बाट जारी राख्नुहोस् थिच्नुहोस्।')}</Txt>
      <Button onPress={() => toSignIn()} title={t('Back to sign in', 'साइन इनमा फर्कनुहोस्')}/>
    </Page>;
  }
  return <Page onBack={toSignIn} footer={<View style={{ gap: space.md }}>
    <ErrorNotice error={f.error}/>
    <Button title={f.busy ? t('Opening your books…', 'खाता खोल्दै…') : t('Open my books', 'मेरो खाता खोल्नुहोस्')} busy={f.busy} onPress={f.submit}/>
  </View>}>
    <View style={{ gap: space.sm }}>
      <Txt size="display" weight="heavy" accessibilityRole="header">{t('Set up your business', 'आफ्नो व्यवसाय खोल्नुहोस्')}</Txt>
      <Txt color={colors.muted}>{t(`Signed in with Google as ${f.email}.`, `Google बाट ${f.email} को रूपमा साइन इन।`)}</Txt>
    </View>
    <Animated.View style={[{ gap: space.lg }, shake]}>
      <Field label={t('Business name', 'व्यवसायको नाम')} value={f.form.company} onChangeText={f.set('company')} autoCapitalize="words" error={f.errorFor('company')} maxLength={180}/>
      <Field label={t('Your name', 'तपाईंको नाम')} value={f.form.name} onChangeText={f.set('name')} autoCapitalize="words" autoComplete="name" error={f.errorFor('name')} maxLength={120}/>
      <Field label={t('PAN (optional)', 'PAN (ऐच्छिक)')} value={f.form.pan} onChangeText={f.set('pan')} keyboardType="number-pad" maxLength={9} error={f.errorFor('pan')} hint={t('The 9-digit PAN on your bills.', 'बिलमा भएको ९ अंकको PAN।')}/>
      <Field label={t('Phone (optional)', 'फोन (ऐच्छिक)')} value={f.form.phone} onChangeText={f.set('phone')} keyboardType="phone-pad" autoComplete="tel" maxLength={40}/>
      <Field label={t('Address (optional)', 'ठेगाना (ऐच्छिक)')} value={f.form.address} onChangeText={f.set('address')} maxLength={300}/>
      <SwitchRow label={t('Registered for VAT', 'VAT मा दर्ता')} value={f.vat} onChange={f.setVat}/>
      <View style={{ gap: space.xs }}>
        <Txt weight="bold">{t('Money you have today', 'आज भएको रकम')}</Txt>
        <Txt size="small" color={colors.muted}>{t('These become your opening balances. Leave them empty to enter later.', 'यी सुरुको मौज्दात हुन्छन्। पछि लेख्न खाली छोड्नुहोस्।')}</Txt>
      </View>
      <Field label={t('Cash in hand (Rs)', 'हातमा नगद (रु)')} value={f.form.cash_opening} onChangeText={f.set('cash_opening')} keyboardType="decimal-pad" placeholder="0" error={f.errorFor('cash_opening')} maxLength={16}/>
      <Field label={t('Bank balance (Rs)', 'बैंक मौज्दात (रु)')} value={f.form.bank_opening} onChangeText={f.set('bank_opening')} keyboardType="decimal-pad" placeholder="0" error={f.errorFor('bank_opening')} maxLength={16}/>
    </Animated.View>
  </Page>;
}
