import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import { BarChart3, Bell, BookOpen, Building2, ClipboardList, Lightbulb, Search, Settings, Users, Warehouse } from 'lucide-react-native';
import { useApp } from '../../../../lib/session';
import { isFinance, roleLabel } from '../../../../lib/kinds';
import { Card, Header, Row, Screen, SectionTitle, Txt } from '../../../../ui/kit';
import { space } from '../../../../ui/theme';

type Item = { title: string; detail: string; href: Href; icon: ReactNode; show: boolean };

/* Everything that isn't a daily tab, grouped by the job it does. Only what this person's role can open is listed. */
export default function More() {
  const { me, t, colors } = useApp();
  const finance = isFinance(me);
  const owner = me.role === 'Owner';
  const icon = (I: typeof Users) => <I size={21} color={colors.link}/>;

  const groups: [string, Item[]][] = [
    [t('People and work', 'मान्छे र काम'), [
      { title: t('Customers and suppliers', 'ग्राहक र आपूर्तिकर्ता'), detail: t('Balances, statements, phone numbers', 'बाँकी, खाता, फोन नम्बर'), href: '/contacts', icon: icon(Users), show: me.role !== 'Warehouse' },
      { title: t('Jobs board', 'कामको बोर्ड'), detail: t('Orders in progress and delivery dates', 'चलिरहेका अर्डर र डेलिभरी मिति'), href: '/jobs', icon: icon(ClipboardList), show: me.role !== 'Warehouse' },
      { title: t('Warehouses and branches', 'गोदाम र शाखा'), detail: t('Where your stock and cash are kept', 'सामान र नगद राख्ने ठाउँ'), href: '/warehouses', icon: icon(Warehouse), show: true },
    ]],
    [t('Books', 'खाता'), [
      { title: t('Reports', 'रिपोर्ट'), detail: t('Profit, balance sheet, cash flow, who owes what', 'नाफा, वासलात, नगद प्रवाह, बाँकी'), href: '/reports', icon: icon(BarChart3), show: finance || me.role === 'Sales' },
      { title: t('Accounting', 'लेखा'), detail: t('Journals, money moves, bank statement, period lock', 'जर्नल, रकम सराइ, बैंक विवरण, अवधि बन्द'), href: '/accounting', icon: icon(BookOpen), show: finance },
      { title: t('Insights', 'विश्लेषण'), detail: t('Ask a question about your numbers', 'आफ्नो हिसाबबारे प्रश्न सोध्नुहोस्'), href: '/insights', icon: icon(Lightbulb), show: finance },
    ]],
    [t('You', 'तपाईं'), [
      { title: t('Search', 'खोज'), detail: t('Bills, people and products', 'बिल, मान्छे र सामान'), href: '/search', icon: icon(Search), show: true },
      { title: t('Notifications', 'सूचना'), detail: t('Late payments, low stock, jobs due', 'ढिला भुक्तानी, कम सामान, काम'), href: '/notifications', icon: icon(Bell), show: true },
      { title: owner ? t('Settings and company', 'सेटिङ र कम्पनी') : t('Settings', 'सेटिङ'), detail: owner ? t('Team, units, backup, your account', 'टोली, एकाइ, ब्याकअप, खाता') : t('Language, password, your account', 'भाषा, पासवर्ड, खाता'), href: '/settings', icon: icon(Settings), show: true },
    ]],
  ];

  return <>
    <Header title={t('More', 'थप')} back={false} large/>
    <Screen>
      <Card tone="mint" onPress={() => router.push('/settings/account')} accessibilityLabel={t('Your account', 'तपाईंको खाता')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Building2 size={26} color={colors.link}/>
          <View style={{ flex: 1 }}>
            <Txt weight="bold" numberOfLines={1}>{me.company.name}</Txt>
            <Txt size="small" color={colors.ink2} numberOfLines={1}>{me.name}, {t(...(roleLabel[me.role] ?? [me.role, me.role]))}</Txt>
          </View>
        </View>
      </Card>
      {groups.map(([title, items]) => {
        const visible = items.filter(i => i.show);
        if (!visible.length) return null;
        return <View key={title} style={{ gap: space.xs }}>
          <SectionTitle title={title}/>
          <Card style={{ paddingVertical: space.xs }}>
            {visible.map((i, n) => <Row detailLines={2} key={String(i.href)} title={i.title} detail={i.detail} icon={i.icon} last={n === visible.length - 1} onPress={() => router.push(i.href)}/>)}
          </Card>
        </View>;
      })}
    </Screen>
  </>;
}
