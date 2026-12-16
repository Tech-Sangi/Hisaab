import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { API_URL } from '../../../lib/api';
import { roleLabel } from '../../../lib/kinds';
import { useApp } from '../../../lib/session';
import { Card, Header, Notice, Row, Screen, SectionTitle, Txt } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { ActivityLog } from '../../../features/settings/ActivityLog';
import { Help } from '../../../features/settings/Help';
import { confirmAction } from '../../../features/settings/shared';
import { UpdateSettings } from '../../../features/updates/updates';

export default function Settings() {
  const { t, me, colors, language, calendar, themeChoice, signOut } = useApp();
  const [log, setLog] = useState(false);
  const [help, setHelp] = useState(false);
  const [linkError, setLinkError] = useState('');
  const owner = me.role === 'Owner';
  const books = owner || me.role === 'Accountant';
  const version = Constants.expoConfig?.version ?? '';

  const prefs = [
    language === 'ne' ? 'नेपाली' : 'English',
    calendar === 'bs' ? t('BS dates', 'वि.सं. मिति') : t('AD dates', 'ई.सं. मिति'),
    themeChoice === 'light' ? t('Light', 'उज्यालो') : themeChoice === 'dark' ? t('Dark', 'अँध्यारो') : t('Matches phone', 'फोन अनुसार'),
    t('receipt paper, reminders', 'रसिद कागज, सम्झना'),
  ].join(', ');

  async function privacy() {
    setLinkError('');
    try { await Linking.openURL(`${API_URL}/privacy.html`); }
    catch { setLinkError(t('The privacy policy could not be opened. Check that a web browser is installed.', 'गोपनीयता नीति खुलेन। फोनमा ब्राउजर छ कि जाँच्नुहोस्।')); }
  }

  async function leave() {
    const ok = await confirmAction(t('Sign out of Hisaab?', 'Hisaab बाट साइन आउट गर्ने?'),
      t('You will need your email and password to sign in again on this phone. Nothing in the books changes.', 'यो फोनमा फेरि साइन इन गर्न इमेल र पासवर्ड चाहिन्छ। लेखामा केही बदलिँदैन।'),
      t('Sign out', 'साइन आउट'), t('Cancel', 'रद्द'));
    if (ok) await signOut();
  }

  return <>
    <Header title={t('Settings', 'सेटिङ')} subtitle={me.company.name}/>
    <Screen>
      <Card>
        <SectionTitle title={t('You', 'तपाईं')}/>
        <Row detailLines={2} title={t('My account', 'मेरो खाता')} detail={`${me.name}, ${t(...(roleLabel[me.role] ?? [me.role, me.role]))}`} onPress={() => router.push('/settings/account')}/>
        <Row detailLines={2} title={t('This phone', 'यो फोन')} detail={prefs} onPress={() => router.push('/settings/preferences')} last/>
      </Card>

      {books && <Card>
        <SectionTitle title={t('Company', 'कम्पनी')}/>
        {owner && <Row detailLines={2} title={t('Company details', 'कम्पनी विवरण')} detail={t('Name, PAN, invoice note, accounting style', 'नाम, PAN, बीजक टिप्पणी, लेखा शैली')} onPress={() => router.push('/settings/company')}/>}
        {owner && <Row detailLines={2} title={t('Units', 'एकाइहरू')} detail={me.company.units.slice(0, 5).join(', ') + (me.company.units.length > 5 ? '…' : '')} onPress={() => router.push('/settings/units')}/>}
        {owner && <Row detailLines={2} title={t('Team and roles', 'टोली र भूमिका')} detail={t('Add staff, change roles, reset passwords', 'कर्मचारी थप्नुहोस्, भूमिका बदल्नुहोस्, पासवर्ड राख्नुहोस्')} onPress={() => router.push('/settings/team')}/>}
        <Row detailLines={2} title={t('Branches and warehouses', 'शाखा र गोदाम')} detail={me.warehouses.map(w => w.name).join(', ')} onPress={() => router.push('/warehouses')}/>
        <Row detailLines={2} title={t('Excel backup', 'एक्सेल ब्याकअप')} detail={t('Every record and the main reports in one file', 'सबै अभिलेख र मुख्य प्रतिवेदन एउटै फाइलमा')} onPress={() => router.push('/settings/backup')} last={!owner}/>
        {owner && <Row detailLines={2} title={t('Activity log', 'गतिविधि अभिलेख')} detail={t('Who changed what, and when', 'कसले के कहिले बदल्यो')} onPress={() => setLog(true)} last/>}
      </Card>}

      <Card>
        <SectionTitle title={t('Help', 'सहायता')}/>
        <Row detailLines={2} title={t('Getting started', 'सुरुवात')} detail={t('The order to set up your books in', 'लेखा कुन क्रममा मिलाउने')} onPress={() => setHelp(true)}/>
        <Row detailLines={2} title={t('Privacy policy', 'गोपनीयता नीति')} detail={t('Opens in your browser', 'ब्राउजरमा खुल्छ')} onPress={privacy} last/>
        {linkError ? <Notice tone="error">{linkError}</Notice> : null}
      </Card>

      <UpdateSettings version={version}/>

      <Card onPress={leave} accessibilityLabel={t('Sign out', 'साइन आउट')}>
        <Txt weight="semibold" color={colors.error}>{t('Sign out', 'साइन आउट')}</Txt>
        <Txt size="small" color={colors.muted}>{me.email}</Txt>
      </Card>

      <View style={{ alignItems: 'center', gap: space.xxs }}>
        <Txt size="small" color={colors.muted}>{Platform.OS === 'ios' ? t(`Hisaab for iPhone, version ${version}`, `Hisaab आइफोन, संस्करण ${version}`) : t(`Hisaab for Android, version ${version}`, `Hisaab एन्ड्रोइड, संस्करण ${version}`)}</Txt>
        <Txt size="tiny" color={colors.muted}>{API_URL.replace(/^https?:\/\//, '')}</Txt>
      </View>
    </Screen>
    {owner && <ActivityLog visible={log} onClose={() => setLog(false)}/>}
    <Help visible={help} onClose={() => setHelp(false)}/>
  </>;
}
