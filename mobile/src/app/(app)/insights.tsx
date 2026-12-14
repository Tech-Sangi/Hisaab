import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { send, type Evidence, type InsightCard, type Insights as Snapshot } from '../../lib/api';
import { npr, num } from '../../lib/format';
import { isFinance } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { Button, Card, Chip, Empty, ErrorNotice, Field, Header, Notice, QueryView, Row, Screen, SectionTitle, Skeleton, Txt, useDateLabel } from '../../ui/kit';
import { radius, space } from '../../ui/theme';
import { appHref } from '../../features/home/links';

type Answer = { answer: string; suggestion?: string; evidence: Evidence[]; period: { start: string; end: string }; as_of: string; provider_status: string; limitations: string[] };

const PROMPTS: [string, string][] = [
  ['Which customers should I follow up with?', 'कुन ग्राहकसँग रकम उठाउन सम्पर्क गरूँ?'],
  ['Why did gross profit change?', 'कुल नाफा किन बदलियो?'],
  ['What stock should I review?', 'कुन मौज्दात हेर्नुपर्छ?'],
];

export default function InsightsScreen() {
  const { me, t } = useApp();
  if (!isFinance(me)) return <>
    <Header title={t('Business insights', 'व्यवसायको अन्तर्दृष्टि')}/>
    <Screen><Notice>{t('Insights use costs and profit, so only the Owner, Accountant and Viewer can see them.', 'अन्तर्दृष्टिमा लागत र नाफा हुन्छ, त्यसैले मालिक, लेखापाल र हेर्ने व्यक्तिले मात्र देख्छन्।')}</Notice></Screen>
  </>;
  return <InsightsBody/>;
}

function InsightsBody() {
  const { t, language, colors } = useApp();
  const query = useData<Snapshot>('/insights');
  const [question, setQuestion] = useState('');
  const [touched, setTouched] = useState(false);
  const ask = useMutation({ mutationFn: (q: string) => send<Answer>('/insights/ask', { question: q.trim(), language }) });
  const tooShort = question.trim().length < 3;
  const submit = (q: string) => { setTouched(true); if (q.trim().length >= 3) ask.mutate(q); };
  return <>
    <Header title={t('Business insights', 'व्यवसायको अन्तर्दृष्टि')} subtitle={t('From your posted records', 'प्रविष्ट कारोबारबाट')}/>
    <Screen keyboard refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <Card>
        <Txt size="heading" weight="bold" accessibilityRole="header">{t('Ask about your business', 'आफ्नो व्यवसायबारे सोध्नुहोस्')}</Txt>
        <Field label={t('Your question', 'तपाईंको प्रश्न')} value={question} onChangeText={setQuestion} maxLength={500} multiline
          placeholder={t('What should I focus on this week?', 'यो हप्ता कुन कुरामा ध्यान दिऊँ?')}
          error={touched && tooShort ? t('Write at least 3 characters.', 'कम्तीमा ३ अक्षर लेख्नुहोस्।') : undefined}
          returnKeyType="send" onSubmitEditing={() => submit(question)}/>
        <Button title={t('Ask', 'सोध्नुहोस्')} busy={ask.isPending} onPress={() => submit(question)}/>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {PROMPTS.map(([en, ne]) => <Chip key={en} label={t(en, ne)} onPress={() => { if (ask.isPending) return; setQuestion(t(en, ne)); submit(t(en, ne)); }}/>)}
        </View>
        <ErrorNotice error={ask.error}/>
        {ask.data && <AnswerView answer={ask.data}/>}
      </Card>

      <QueryView query={query} loading={<Skeleton rows={3}/>}>{data => <>
        <SectionTitle title={t('Worth a look now', 'अहिले हेर्नुपर्ने')}/>
        {data.cards.length ? data.cards.map(card => <InsightCardView key={card.id} card={card}/>)
          : <Card><Empty title={t('More history will bring more insight', 'थप कारोबारसँगै थप अन्तर्दृष्टि')} description={t('There are no signals to act on in the recorded data. Post sales, purchases and payments to build a clearer picture.', 'अहिले तथ्याङ्कमा कार्ययोग्य संकेत छैन। बिक्री, खरिद र भुक्तानी प्रविष्ट गर्नुहोस्।')}/></Card>}
        <Card tone="mint">
          <Txt weight="bold">{t('How to read these', 'यी कसरी बुझ्ने')}</Txt>
          <Txt size="small" color={colors.ink2}>{t('Numbers are calculated by the accounting engine. AI can explain and suggest; it cannot change your books. Recommendations are hypotheses, not guaranteed outcomes. Missing transactions affect the picture.', 'हिसाब लेखा प्रणालीले निकाल्छ। AI ले व्याख्या र सुझाव दिन्छ; कारोबार बदल्न सक्दैन। सुझाव अनुमान हुन्, निश्चित परिणाम होइनन्। छुटेका कारोबारले निष्कर्षमा असर गर्छ।')}</Txt>
          <Txt size="small" color={colors.ink2}>{t('Stock alerts use your reorder levels. Slow stock means no recorded sales in 60 days. Comparisons use the same elapsed days of the previous month.', 'मौज्दात संकेत तपाईंले तोकेको सीमामा आधारित छन्। सुस्त मौज्दातमा ६० दिन बिक्री नभएको हुन्छ। तुलना गत महिनाको समान दिनसम्म हुन्छ।')}</Txt>
          {language === 'en' && data.limitations.map(l => <Txt key={l} size="small" color={colors.ink2}>{l}</Txt>)}
        </Card>
      </>}</QueryView>
    </Screen>
  </>;
}

function AnswerView({ answer }: { answer: Answer }) {
  const { t, colors } = useApp();
  const from = useDateLabel(answer.period.start), to = useDateLabel(answer.period.end);
  return <View accessibilityLiveRegion="polite" style={{ gap: space.sm, marginTop: space.xs }}>
    <Txt weight="bold">{t('What your records show', 'कारोबारले देखाएको कुरा')}</Txt>
    <Txt selectable>{answer.answer}</Txt>
    {answer.suggestion ? <Card tone="mint">
      <Txt size="small" weight="bold">{t('AI suggestion to review', 'समीक्षा गर्न AI सुझाव')}</Txt>
      <Txt size="small" selectable color={colors.ink2}>{answer.suggestion}</Txt>
    </Card> : null}
    <EvidenceList items={answer.evidence} money/>
    <Txt size="tiny" color={colors.muted}>
      {t(`Period ${from} to ${to}. `, `अवधि ${from} देखि ${to}। `)}
      {answer.provider_status === 'ai_assisted' ? t('AI-assisted explanation.', 'AI-सहायता व्याख्या।') : t('Worked out from your numbers.', 'तथ्यमा आधारित व्याख्या।')}
    </Txt>
  </View>;
}

/* Evidence rows open the record behind them when the app has a screen for it. */
function EvidenceList({ items, money, count }: { items: Evidence[]; money: boolean; count?: boolean }) {
  return <View>{items.map((e, i) => {
    const href = appHref(e.href);
    return <Row key={`${e.href}-${i}`} last={i === items.length - 1} title={e.label}
      right={money ? npr(e.amount) : count ? num(e.amount) : e.amount}
      onPress={href ? () => router.push(href) : undefined}/>;
  })}</View>;
}

function InsightCardView({ card }: { card: InsightCard }) {
  const { t, language, colors } = useApp();
  const [open, setOpen] = useState(false);
  const href = appHref(card.href);
  const amount = ['collections', 'slow_stock'].includes(card.id) ? npr(card.amount) : card.id === 'concentration' ? `${card.amount}%` : card.amount;
  const evidenceMoney = ['collections', 'slow_stock', 'concentration'].includes(card.id);
  return <Card>
    <Pill attention={card.severity === 'attention'}/>
    <Txt size="heading" weight="bold">{language === 'ne' ? card.title_ne : card.title}</Txt>
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
      <Txt size="title" weight="bold" numeric>{amount}</Txt>
      <Txt size="small" color={colors.muted} style={{ flex: 1 }}>{card.metric}</Txt>
    </View>
    <Txt color={colors.ink2}>{language === 'ne' ? card.description_ne : card.description}</Txt>
    {card.evidence.length > 0 && <Button small variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
      title={open ? t('Hide supporting records', 'सम्बन्धित कारोबार लुकाउनुहोस्') : t(`Show supporting records (${card.evidence.length})`, `सम्बन्धित कारोबार हेर्नुहोस् (${card.evidence.length})`)}
      onPress={() => setOpen(!open)}/>}
    {open && <EvidenceList items={card.evidence} money={evidenceMoney} count={card.id === 'reorder'}/>}
    {href && <Button small variant="quiet" title={t('Review in detail', 'विस्तारमा हेर्नुहोस्')} onPress={() => router.push(href)}/>}
  </Card>;
}

function Pill({ attention }: { attention: boolean }) {
  const { t, colors } = useApp();
  return <View style={{ alignSelf: 'flex-start', backgroundColor: attention ? colors.warningBg : colors.mint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
    <Txt size="tiny" weight="bold" color={attention ? colors.warning : colors.ink2}>{attention ? t('Review recommended', 'समीक्षा सुझाव') : t('Business signal', 'व्यवसाय संकेत')}</Txt>
  </View>;
}
