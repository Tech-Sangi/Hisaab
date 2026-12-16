import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Link } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, API_URL, type AuthOptions } from '../../lib/api';
import { prepareHumanCheck } from '../../lib/humancheck';
import { useSession } from '../../lib/session';
import { AuthFrame } from '../../ui/AuthFrame';
import { Button, ErrorNotice, Field, Notice, PasswordField, Txt } from '../../ui/kit';

export default function SignUp() {
  const { register, t, colors } = useSession();
  const options = useQuery({ queryKey: ['auth-options'], queryFn: () => api<AuthOptions>('/auth/options'), staleTime: Infinity });
  const [form, setForm] = useState({ company: '', name: '', email: '', password: '' });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { prepareHumanCheck().catch(() => undefined); }, []);
  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }));

  const problems = {
    company: form.company.trim().length < 2 ? t('Enter your business name.', 'व्यवसायको नाम लेख्नुहोस्।') : '',
    name: form.name.trim().length < 2 ? t('Enter your name.', 'आफ्नो नाम लेख्नुहोस्।') : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? t('Enter an email like name@example.com.', 'name@example.com जस्तो इमेल लेख्नुहोस्।') : '',
    password: form.password.length < 12 ? t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर प्रयोग गर्नुहोस्।') : '',
  };

  async function submit() {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setBusy(true); setError(null);
    try { await register(form); } catch (e) { setError(e); setBusy(false); }
  }

  if (options.data && !options.data.registration_enabled) {
    return <AuthFrame title={t('Ask your Owner for an account', 'खाताका लागि मालिकलाई सोध्नुहोस्')} lede={t('New companies aren’t being created from the app right now. If your business already uses Hisaab, the Owner can add you from Settings → Team.', 'अहिले एपबाट नयाँ कम्पनी बनाइँदैन। तपाईंको व्यवसायले Hisaab प्रयोग गर्छ भने मालिकले सेटिङ → टिमबाट थप्न सक्नुहुन्छ।')}>
      <Link href="/sign-in" asChild><Button title={t('Back to sign in', 'साइन इनमा फर्कनुहोस्')}/></Link>
    </AuthFrame>;
  }

  return <AuthFrame title={t('Start your company’s books', 'आफ्नो कम्पनीको हिसाब सुरु गर्नुहोस्')} lede={t('You become the Owner. You can add billing and accounts staff afterwards.', 'तपाईं मालिक हुनुहुनेछ। पछि बिलिङ र लेखा कर्मचारी थप्न सक्नुहुन्छ।')}>
    <Field label={t('Business name', 'व्यवसायको नाम')} value={form.company} onChangeText={set('company')} placeholder={t('e.g. Shrestha Traders', 'जस्तै: श्रेष्ठ ट्रेडर्स')} autoCapitalize="words" error={tried ? problems.company : ''} maxLength={180}/>
    <Field label={t('Your name', 'तपाईंको नाम')} value={form.name} onChangeText={set('name')} autoCapitalize="words" autoComplete="name" error={tried ? problems.name : ''} maxLength={120}/>
    <Field label={t('Email', 'इमेल')} value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} error={tried ? problems.email : ''} maxLength={254}/>
    <PasswordField label={t('Password', 'पासवर्ड')} value={form.password} onChangeText={set('password')} autoComplete="new-password" textContentType="newPassword" hint={t('At least 12 characters. A short sentence is easy to remember.', 'कम्तीमा १२ अक्षर। छोटो वाक्य सम्झन सजिलो हुन्छ।')} error={tried ? problems.password : ''} maxLength={128}/>
    <ErrorNotice error={error}/>
    <Notice>{t('Hisaab keeps internal accounting records. It is not yet an IRD-approved VAT billing system.', 'Hisaab आन्तरिक लेखा राख्छ। यो अहिले IRD-स्वीकृत VAT बिलिङ प्रणाली होइन।')}</Notice>
    <Button title={busy ? t('Creating…', 'बनाउँदै…') : t('Create account', 'खाता बनाउनुहोस्')} busy={busy} onPress={submit}/>
    <Txt size="small" color={colors.muted} center>{t('Creating an account means you accept how Hisaab handles your data, set out in the privacy policy.', 'खाता बनाउँदा Hisaab ले तपाईंको डेटा कसरी राख्छ भन्ने गोपनीयता नीति स्वीकार गर्नुहुन्छ।')}</Txt>
    <Button variant="ghost" small title={t('Read the privacy policy', 'गोपनीयता नीति पढ्नुहोस्')} onPress={() => Linking.openURL(`${API_URL}/privacy.html`)}/>
    <Link href="/sign-in" asChild><Button variant="quiet" title={t('I already have an account', 'मेरो खाता पहिल्यै छ')}/></Link>
  </AuthFrame>;
}
