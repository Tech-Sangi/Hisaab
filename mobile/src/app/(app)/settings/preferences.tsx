import { useApp } from '../../../lib/session';
import { adLabel, bsLabel } from '../../../lib/format';
import { Card, Header, Screen, Segmented, Txt } from '../../../ui/kit';

/* Choices kept on this phone only: they don't change anything for the rest of the team. */
export default function Preferences() {
  const { t, me, colors, language, setLanguage, calendar, setCalendar, themeChoice, setTheme } = useApp();
  const today = calendar === 'bs' ? bsLabel(me.calendar.bs, language) : adLabel(me.calendar.ad);
  return <>
    <Header title={t('Language, dates and look', 'भाषा, मिति र देखावट')} subtitle={t('Saved on this phone', 'यो फोनमा राखिन्छ')}/>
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
    </Screen>
  </>;
}
