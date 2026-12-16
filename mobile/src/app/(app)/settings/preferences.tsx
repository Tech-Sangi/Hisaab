import { useApp } from '../../../lib/session';
import { adLabel, bsLabel } from '../../../lib/format';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Card, Header, Screen, Segmented, SwitchRow, Txt } from '../../../ui/kit';
import { allowReminders, stopReminders } from '../../../features/reminders/morning';
import { CRASH_DSN } from '../../../lib/crash';
import { usePhonePref } from '../../../lib/prefs';

/* Choices kept on this phone only: they don't change anything for the rest of the team. */
export default function Preferences() {
  const { t, me, colors, language, setLanguage, calendar, setCalendar, themeChoice, setTheme } = useApp();
  const [paper, setPaper] = usePhonePref('receipt.width', '58');
  const [morning, setMorning] = usePhonePref('reminders.morning', 'off');
  const [crash, setCrash] = usePhonePref('crash.reports', 'off');
  const [reminderNote, setReminderNote] = useState('');
  async function toggleMorning(on: boolean) {
    setReminderNote('');
    if (!on) { setMorning('off'); await stopReminders(); return; }
    if (await allowReminders()) setMorning('on');
    else setReminderNote(Platform.OS === 'web'
      ? t('Reminders work in the Android app, not in a browser.', 'सम्झना Android एपमा मात्र चल्छ।')
      : t('Notifications are turned off for Hisaab. Turn them on in the phone’s settings, then try again.', 'Hisaab को सूचना बन्द छ। फोनको सेटिङमा खोलेर फेरि प्रयास गर्नुहोस्।'));
  }
  const today = calendar === 'bs' ? bsLabel(me.calendar.bs, language) : adLabel(me.calendar.ad);
  return <>
    <Header title={t('This phone', 'यो फोन')} subtitle={t('Saved on this phone', 'यो फोनमा राखिन्छ')}/>
    <Screen>
      <Card>
        <Segmented label={t('Language', 'भाषा')} value={language} onChange={setLanguage}
          options={[{ value: 'en', label: 'English' }, { value: 'ne', label: 'नेपाली' }]}/>
        <Txt size="small" color={colors.muted}>{t('Names, numbers and invoices you print are not translated.', 'नाम, अङ्क र छापिने बीजक अनुवाद हुँदैनन्।')}</Txt>
      </Card>
      <Card>
        <Segmented label={t('Dates', 'मिति')} value={calendar} onChange={setCalendar}
          options={[{ value: 'bs', label: t('Bikram Sambat (BS)', 'विक्रम संवत् (वि.सं.)') }, { value: 'ad', label: t('English (AD)', 'अंग्रेजी (ई.सं.)') }]}/>
        <Txt size="small" color={colors.muted}>{t(`Today shows as ${today}.`, `आज ${today} देखिन्छ।`)}</Txt>
      </Card>
      <Card>
        <Segmented label={t('Look', 'देखावट')} value={themeChoice} onChange={setTheme}
          options={[{ value: 'light', label: t('Light', 'उज्यालो') }, { value: 'dark', label: t('Dark', 'अँध्यारो') }, { value: 'system', label: t('Match phone', 'फोन अनुसार') }]}/>
        <Txt size="small" color={colors.muted}>{t('Match phone follows the light or dark setting of this phone.', 'फोन अनुसार रोज्दा यो फोनको उज्यालो वा अँध्यारो सेटिङ पछ्याउँछ।')}</Txt>
      </Card>
      <Card>
        <Segmented label={t('Receipt paper', 'रसिदको कागज')} value={paper} onChange={setPaper}
          options={[{ value: '58', label: '58 mm' }, { value: '80', label: '80 mm' }]}/>
        <Txt size="small" color={colors.muted}>{t('The roll width of your counter’s thermal printer. Most small Bluetooth printers use 58 mm.', 'काउन्टरको थर्मल प्रिन्टरको रोल चौडाइ। धेरैजसो सानो ब्लुटुथ प्रिन्टर ५८ mm हुन्छ।')}</Txt>
      </Card>
      <Card>
        <SwitchRow label={t('Morning reminder at 9:00', 'बिहान ९:०० बजे सम्झना')} value={morning === 'on'} onChange={toggleMorning}
          hint={t('A notification with what needed you when the app last checked: late payments, bills due, low stock. Made on this phone; nothing is sent anywhere.', 'एपले पछिल्लो पटक जाँच्दा के बाँकी थियो भन्ने सूचना। यही फोनमा बन्छ; कतै पठाइँदैन।')}/>
        {reminderNote ? <Txt size="small" color={colors.warning}>{reminderNote}</Txt> : null}
        {CRASH_DSN ? <SwitchRow label={t('Send crash reports', 'क्र्यास रिपोर्ट पठाउनुहोस्')} value={crash === 'on'} onChange={v => setCrash(v ? 'on' : 'off')}
          hint={t('If the app crashes, the error and phone model go to Tech Sangi so it can be fixed. No names, amounts or anything you typed. Starts next time the app opens.', 'एप बिग्रिएमा त्रुटि र फोन मोडल Tech Sangi लाई जान्छ। नाम, रकम वा लेखेको केही जाँदैन। अर्कोपटक एप खोल्दा सुरु हुन्छ।')}/> : null}
      </Card>
    </Screen>
  </>;
}
