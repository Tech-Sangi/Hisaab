import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../../../lib/session';
import { Card, Empty, Header, Row, Screen, SectionTitle, Txt, Button } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { RangeLabel, RangePicker, rangeFromParams, rangeQuery, useResolvedRange, type RangeValue } from '../../../features/reports/range';
import { allowedReports } from '../../../features/reports/statement';

export default function ReportsIndex() {
  const { t, me, colors } = useApp();
  const params = useLocalSearchParams<{ range?: string; start?: string; end?: string }>();
  const [range, setRange] = useState<RangeValue>(() => rangeFromParams(params));
  const resolved = useResolvedRange(range);
  const reports = allowedReports(me);

  if (!reports.length) return <>
    <Header title={t('Reports', 'प्रतिवेदन')}/>
    <Screen><Empty title={t('Reports are for the accounts team', 'प्रतिवेदन लेखा टोलीका लागि हुन्')} description={t('Ask the owner if you need to see the business figures.', 'व्यवसायको तथ्याङ्क चाहिए मालिकलाई सोध्नुहोस्।')}
      action={<Button variant="quiet" title={t('Back to home', 'गृहपृष्ठमा फर्कनुहोस्')} onPress={() => router.replace('/')}/>}/></Screen>
  </>;

  return <>
    <Header title={t('Reports', 'प्रतिवेदन')} subtitle={me.company.name}/>
    <Screen>
      <View style={{ gap: space.sm }}>
        <Txt size="small" weight="semibold" color={colors.ink2}>{t('Period', 'अवधि')}</Txt>
        <RangePicker value={range} onChange={setRange}/>
        {resolved ? <RangeLabel start={resolved.start} end={resolved.end}/> : null}
      </View>
      <View>
        <SectionTitle title={t('Choose a report', 'प्रतिवेदन छान्नुहोस्')}/>
        <Card style={{ paddingVertical: 0 }}>
          {reports.map((r, i) => <Row detailLines={2} key={r.kind} title={t(...r.title)} detail={t(...r.description)} last={i === reports.length - 1}
            onPress={() => router.push(`/reports/${r.kind}?${rangeQuery(range)}`)}/>)}
        </Card>
      </View>
      <Txt size="small" color={colors.muted}>{t('Based on posted transactions. Drafts are left out. Reports that show a single day use the end of the period.', 'प्रविष्ट कारोबारमा आधारित। मस्यौदा समावेश छैन। एक मितिको प्रतिवेदनले अवधिको अन्तिम मिति प्रयोग गर्छ।')}</Txt>
    </Screen>
  </>;
}
