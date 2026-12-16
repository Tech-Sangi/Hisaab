import { useState } from 'react';
import { View } from 'react-native';
import { send } from '../../lib/api';
import { humanProof } from '../../lib/humancheck';
import { useSession } from '../../lib/session';
import { Page, toSignIn } from '../../features/auth/screens';
import { Button, ErrorNotice, Field, Notice, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/* The reset link in the email opens the Hisaab website, where the new password is chosen; the app then signs in with it. */
export default function Forgot() {
  const { t, colors } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ minutes: number } | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function submit() {
    if (!email.trim()) { setError(new Error(t('Enter the email you sign in with.', 'साइन इन गर्ने इमेल लेख्नुहोस्।'))); return; }
    setBusy(true); setError(null);
    try { setSent(await send<{ minutes: number }>('/auth/password-reset', { email: email.trim() }, await humanProof())); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  }

  const heading = (title: string, lede: string) => <View style={{ gap: space.sm }}>
    <Txt size="display" weight="heavy" accessibilityRole="header">{title}</Txt>
    <Txt color={colors.muted}>{lede}</Txt>
  </View>;

  if (sent) return <Page onBack={toSignIn}>
    {heading(t('Check your email', 'इमेल हेर्नुहोस्'), t(`If an account uses ${email.trim()}, a reset link is on its way. It works once, for ${sent.minutes} minutes. Open it, choose a new password, then sign in here.`, `${email.trim()} मा खाता भए रिसेट लिंक पठाइएको छ। यो एकपटक, ${sent.minutes} मिनेटसम्म चल्छ। नयाँ पासवर्ड राखेर यहाँ साइन इन गर्नुहोस्।`))}
    <Notice>{t('No email after a few minutes? Check spam, or ask your company Owner to set a temporary password.', 'केही मिनेटमा इमेल आएन? स्प्याम हेर्नुहोस् वा मालिकलाई अस्थायी पासवर्ड राख्न भन्नुहोस्।')}</Notice>
    <Button onPress={toSignIn} title={t('Back to sign in', 'साइन इनमा फर्कनुहोस्')}/>
  </Page>;

  return <Page onBack={toSignIn}>
    {heading(t('Reset your password', 'पासवर्ड रिसेट गर्नुहोस्'), t('We’ll email you a link to choose a new one.', 'नयाँ पासवर्ड राख्ने लिंक इमेलमा पठाउँछौं।'))}
    <Field label={t('Email', 'इमेल')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} returnKeyType="send" onSubmitEditing={submit}/>
    <ErrorNotice error={error}/>
    <Button title={busy ? t('Sending…', 'पठाउँदै…') : t('Email me a reset link', 'रिसेट लिंक इमेल गर्नुहोस्')} busy={busy} onPress={submit}/>
    <Button onPress={toSignIn} variant="quiet" title={t('Back to sign in', 'साइन इनमा फर्कनुहोस्')}/>
  </Page>;
}
