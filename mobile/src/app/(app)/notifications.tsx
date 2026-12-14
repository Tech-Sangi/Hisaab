import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Card, Empty, Header, QueryView, Screen, Skeleton, Txt } from '../../ui/kit';
import { radius, space } from '../../ui/theme';
import { appHref } from '../../features/home/links';
import { useNotices, type Notice } from '../../features/home/notices';

/* What needs attention now. The server works the list out each time, so an item leaves once it is dealt with. */
export default function Notifications() {
  const { t } = useApp();
  const query = useNotices();
  return <>
    <Header title={t('Needs attention', 'ध्यान दिनुपर्ने')}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <QueryView query={query} loading={<Skeleton rows={3}/>}>{items => !items.length
        ? <Empty title={t('Nothing needs your attention', 'ध्यान दिनुपर्ने केही छैन')} description={t('Late payments, bills falling due, low stock and unposted drafts show up here.', 'ढिला भुक्तानी, तिर्नुपर्ने बिल, कम मौज्दात र प्रविष्ट नभएका मस्यौदा यहाँ देखिन्छ।')}/>
        : <View style={{ gap: space.md }}>{items.map(x => <NoticeCard key={x.kind} item={x}/>)}</View>}
      </QueryView>
    </Screen>
  </>;
}

function NoticeCard({ item }: { item: Notice }) {
  const { t, language, colors } = useApp();
  const href = appHref(item.href);
  const high = item.severity === 'high';
  const title = language === 'ne' ? item.title_ne : item.title;
  const body = <>
    <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: high ? colors.error : colors.warning }}/>
    <View style={{ flex: 1, gap: 2 }}>
      <Txt size="tiny" weight="bold" color={high ? colors.error : colors.warning}>{high ? t('Urgent', 'जरुरी') : t('To do', 'गर्नुपर्ने')}</Txt>
      <Txt weight="semibold">{title}</Txt>
      {/* The server writes the detail line in English only. */}
      <Txt size="small" color={colors.muted}>{item.detail}</Txt>
    </View>
    {href && <ChevronRight size={18} color={colors.muted}/>}
  </>;
  const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md };
  if (!href) return <Card><View style={style}>{body}</View></Card>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${high ? t('Urgent', 'जरुरी') : ''} ${title}. ${item.detail}`} onPress={() => router.push(href)}
    style={({ pressed }) => [{ backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.rule2 }, style, pressed && { opacity: 0.85 }]}>
    {body}
  </Pressable>;
}
