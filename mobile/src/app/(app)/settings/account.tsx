import { useState } from 'react';
import { View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { send } from '../../../lib/api';
import { roleLabel } from '../../../lib/kinds';
import { useApp } from '../../../lib/session';
import { Button, Card, Divider, ErrorNotice, Header, Notice, Pair, PasswordField, Screen, SectionTitle, Txt } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { confirmAction, tell } from '../../../features/settings/shared';

function ChangePassword() {
  const { t } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const change = useMutation({
    mutationFn: () => send<{ changed: boolean }>('/me/password', { current_password: current, new_password: next }),
    onSuccess: () => { setCurrent(''); setNext(''); setAgain(''); setTried(false); },
  });
  const problems = {
    current: !current ? t('Enter the password you use now.', 'अहिले प्रयोग गर्ने पासवर्ड लेख्नुहोस्।') : '',
    next: next.length < 12 ? t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर राख्नुहोस्।') : next === current ? t('Choose a password different from the current one.', 'हालको भन्दा फरक पासवर्ड छान्नुहोस्।') : '',
    again: again !== next ? t('The two new passwords don’t match.', 'दुई नयाँ पासवर्ड मिलेनन्।') : '',
  };
  const valid = !problems.current && !problems.next && !problems.again;
  const edit = (set: (v: string) => void) => (v: string) => { set(v); if (change.isSuccess || change.isError) change.reset(); };
  return <Card>
    <SectionTitle title={t('Change your password', 'पासवर्ड परिवर्तन')}/>
    <Txt size="small">{t('Your other phones and computers will be signed out. This phone stays signed in.', 'अन्य फोन र कम्प्युटरबाट साइन आउट हुन्छ। यो फोन साइन इन नै रहन्छ।')}</Txt>
    <PasswordField label={t('Current password', 'हालको पासवर्ड')} value={current} onChangeText={edit(setCurrent)} autoComplete="current-password" textContentType="password" error={tried ? problems.current : undefined}/>
    <PasswordField label={t('New password', 'नयाँ पासवर्ड')} value={next} onChangeText={edit(setNext)} autoComplete="new-password" textContentType="newPassword" maxLength={128}
      hint={t('At least 12 characters.', 'कम्तीमा १२ अक्षर।')} error={tried ? problems.next : undefined}/>
    <PasswordField label={t('Repeat new password', 'नयाँ पासवर्ड दोहोर्याउनुहोस्')} value={again} onChangeText={edit(setAgain)} autoComplete="new-password" textContentType="newPassword" maxLength={128} error={tried ? problems.again : undefined}/>
    <ErrorNotice error={change.error}/>
    {change.isSuccess && <Notice tone="success">{t('Password changed. Your other devices were signed out.', 'पासवर्ड परिवर्तन भयो। अन्य उपकरणबाट साइन आउट गरियो।')}</Notice>}
    <Button title={t('Change password', 'पासवर्ड परिवर्तन गर्नुहोस्')} busy={change.isPending} onPress={() => { setTried(true); if (valid) change.mutate(); }}/>
  </Card>;
}

function DeleteAccount() {
  const { t, me, colors, forget } = useApp();
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const remove = useMutation({ mutationFn: () => send<{ deleted: boolean; company_closed: boolean }>('/me/delete', { password }) });

  async function start() {
    setTried(true);
    remove.reset();
    if (!password) return;
    const ok = await confirmAction(t('Delete your account?', 'आफ्नो खाता मेटाउने?'),
      t(`Your login for ${me.email} is erased and you are signed out everywhere. This can’t be undone.`, `${me.email} को लगइन मेटिन्छ र सबै ठाउँबाट साइन आउट हुन्छ। यो फिर्ता गर्न सकिँदैन।`),
      t('Delete', 'मेटाउनुहोस्'), t('Cancel', 'रद्द'));
    if (!ok) return;
    try {
      const result = await remove.mutateAsync();
      setPassword('');
      await forget();
      tell(t('Your account was deleted', 'तपाईंको खाता मेटाइयो'), result.company_closed
        ? t(`You were the last person in ${me.company.name}, so nobody can sign in to it now. Its books are kept as business records.`, `तपाईं ${me.company.name} को अन्तिम व्यक्ति हुनुहुन्थ्यो, त्यसैले अब कसैले साइन इन गर्न सक्दैन। लेखा व्यावसायिक अभिलेखका रूपमा राखिन्छ।`)
        : t(`${me.company.name}’s books stay with the rest of the team.`, `${me.company.name} को लेखा बाँकी टोलीसँग रहन्छ।`));
    } catch { /* shown below from remove.error */ }
  }

  return <View style={{ gap: space.md, borderWidth: 1, borderColor: colors.error, borderRadius: 18, padding: space.lg, backgroundColor: colors.card }}>
    <Txt size="heading" weight="bold" color={colors.error} accessibilityRole="header">{t('Delete my account', 'मेरो खाता मेटाउनुहोस्')}</Txt>
    <View style={{ gap: space.sm }}>
      <Txt size="small">{t('What happens:', 'के हुन्छ:')}</Txt>
      <Txt size="small">{t('• Your login, name and email are erased, and you are signed out on every phone and computer.', '• तपाईंको लगइन, नाम र इमेल मेटिन्छ, र सबै फोन र कम्प्युटरबाट साइन आउट हुन्छ।')}</Txt>
      <Txt size="small">{t('• The company’s books stay. Businesses must keep their accounting records, and your posted transactions remain part of them.', '• कम्पनीको लेखा रहन्छ। व्यवसायले लेखा अभिलेख राख्नैपर्छ, र तपाईंले प्रविष्ट गरेका कारोबार त्यसैमा रहन्छन्।')}</Txt>
      <Txt size="small">{t('• If you are the last person in the company, nobody will be able to open it again.', '• तपाईं कम्पनीको अन्तिम व्यक्ति हुनुहुन्छ भने, अब कसैले यो खोल्न सक्दैन।')}</Txt>
      {me.role === 'Owner' && <Txt size="small">{t('• If you are the only Owner and others are on the team, first make someone else an Owner under Team and roles.', '• तपाईं एक मात्र मालिक हुनुहुन्छ र टोलीमा अरू हुनुहुन्छ भने, पहिले टोली र भूमिकामा अर्कोलाई मालिक बनाउनुहोस्।')}</Txt>}
    </View>
    <PasswordField label={t('Your password', 'तपाईंको पासवर्ड')} value={password} onChangeText={v => { setPassword(v); remove.reset(); }} autoComplete="current-password" textContentType="password"
      error={tried && !password ? t('Enter your password to confirm it’s you.', 'तपाईं नै हो भनी पुष्टि गर्न पासवर्ड लेख्नुहोस्।') : undefined}/>
    <ErrorNotice error={remove.error}/>
    <Button variant="danger" title={t('Delete my account', 'मेरो खाता मेटाउनुहोस्')} busy={remove.isPending} onPress={start}/>
  </View>;
}

export default function Account() {
  const { t, me, signOut } = useApp();
  const [leaving, setLeaving] = useState(false);
  async function leave() {
    const ok = await confirmAction(t('Sign out of Hisaab?', 'Hisaab बाट साइन आउट गर्ने?'),
      t('You will need your email and password to sign in again on this phone.', 'यो फोनमा फेरि साइन इन गर्न इमेल र पासवर्ड चाहिन्छ।'),
      t('Sign out', 'साइन आउट'), t('Cancel', 'रद्द'));
    if (!ok) return;
    setLeaving(true);
    try { await signOut(); } finally { setLeaving(false); }
  }
  return <>
    <Header title={t('My account', 'मेरो खाता')}/>
    <Screen keyboard>
      <Card>
        <Pair label={t('Name', 'नाम')} value={me.name}/>
        <Pair label={t('Email', 'इमेल')} value={me.email}/>
        <Pair label={t('Role', 'भूमिका')} value={t(...(roleLabel[me.role] ?? [me.role, me.role]))}/>
        <Pair label={t('Company', 'कम्पनी')} value={me.company.name}/>
        {me.warehouse_id ? <Pair label={t('Works in', 'काम गर्ने गोदाम')} value={me.warehouses.find(w => w.id === me.warehouse_id)?.name}/> : null}
        {me.role !== 'Owner' && <Txt size="small">{t('To change your name, email or role, ask the company’s Owner.', 'नाम, इमेल वा भूमिका बदल्न कम्पनीको मालिकलाई भन्नुहोस्।')}</Txt>}
      </Card>
      <ChangePassword/>
      <Button variant="quiet" title={t('Sign out', 'साइन आउट')} busy={leaving} onPress={leave}/>
      <Divider/>
      <DeleteAccount/>
    </Screen>
  </>;
}
