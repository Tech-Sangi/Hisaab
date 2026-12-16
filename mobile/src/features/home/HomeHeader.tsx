import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, Check, Warehouse } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Header, IconButton, Sheet, Txt, useDateLabel } from '../../ui/kit';
import { NewEntryButton } from '../../ui/nav';
import { space } from '../../ui/theme';
import { useNotices } from './notices';

/*
 * Home's navigation bar: a large "Today" title that tucks into the bar on scroll, with the warehouse switch
 * (Owner/Accountant with several), reminders and + in the toolbar. The company and date sit at the top of the
 * hero card (useHomeLine), because Apple's guidance is to keep titles short and not to title a view with a name.
 */
export function HomeHeader() {
  const { me, t, colors, warehouse, setWarehouse } = useApp();
  const notices = useNotices();
  const [picking, setPicking] = useState(false);
  const canPick = ['Owner', 'Accountant'].includes(me.role) && me.warehouses.length > 1 && !me.warehouse_id;
  const viewing = warehouse ? me.warehouses.find(w => w.id === warehouse)?.name : undefined;
  const items = notices.data ?? [];
  const bellLabel = items.length ? t(`Reminders: ${items.length} need attention`, `सूचना: ${items.length} वटामा ध्यान दिनुपर्छ`) : t('Reminders: nothing needs attention', 'सूचना: ध्यान दिनुपर्ने केही छैन');
  const options = [{ id: '', name: t('All warehouses', 'सबै गोदाम') }, ...me.warehouses];
  return <>
    <Header back={false} large title={t('Today', 'आज')} actions={<>
      {canPick && <IconButton label={t(`Viewing ${viewing ?? 'all warehouses'}. Change warehouse`, `${viewing ?? 'सबै गोदाम'} हेर्दै। गोदाम बदल्नुहोस्`)} onPress={() => setPicking(true)}>
        <Warehouse size={22} color={colors.link} strokeWidth={warehouse ? 2.6 : 2}/>
      </IconButton>}
      <IconButton label={bellLabel} badge={items.length} onPress={() => router.push('/notifications')}><Bell size={22} color={colors.link}/></IconButton>
      <NewEntryButton/>
    </>}/>
    {canPick && <Sheet visible={picking} onClose={() => setPicking(false)} title={t('Show figures for', 'कुन गोदामको हिसाब हेर्ने')}>
      <View style={{ paddingBottom: space.sm }}>
        {options.map(o => <Pressable key={o.id || 'all'} accessibilityRole="button" accessibilityState={{ selected: o.id === warehouse }}
          onPress={() => { setWarehouse(o.id); setPicking(false); }} android_ripple={{ color: colors.paper3 }}
          style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? colors.paper3 : 'transparent' })}>
          <Txt weight={o.id === warehouse ? 'semibold' : 'regular'} style={{ flex: 1 }}>{o.name}</Txt>
          {o.id === warehouse && <Check size={20} color={colors.link}/>}
        </Pressable>)}
      </View>
    </Sheet>}
  </>;
}

/* "Himalaya Trading Co., All warehouses, 16 Dec 2026": whose figures these are, for the top of the hero card. */
export function useHomeLine() {
  const { me, t, warehouse } = useApp();
  const today = useDateLabel(me.today);
  const canPick = ['Owner', 'Accountant'].includes(me.role) && me.warehouses.length > 1 && !me.warehouse_id;
  const own = me.warehouse_id ? me.warehouses.find(w => w.id === me.warehouse_id)?.name : undefined;
  const viewing = warehouse ? me.warehouses.find(w => w.id === warehouse)?.name : undefined;
  const place = canPick ? (viewing ?? t('All warehouses', 'सबै गोदाम')) : own;
  return [me.company.name, place, today].filter(Boolean).join(', ');
}
