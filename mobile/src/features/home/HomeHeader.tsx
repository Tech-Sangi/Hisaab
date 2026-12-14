import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, Check, Warehouse } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Header, IconButton, Sheet, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';
import { useNotices } from './notices';

/* Company name, which warehouse the figures are for (Owner/Accountant with several), and the bell. */
export function HomeHeader() {
  const { me, t, colors, warehouse, setWarehouse } = useApp();
  const notices = useNotices();
  const [picking, setPicking] = useState(false);
  const today = useDateLabel(me.today);
  const canPick = ['Owner', 'Accountant'].includes(me.role) && me.warehouses.length > 1 && !me.warehouse_id;
  const own = me.warehouse_id ? me.warehouses.find(w => w.id === me.warehouse_id)?.name : undefined;
  const viewing = warehouse ? me.warehouses.find(w => w.id === warehouse)?.name : undefined;
  const subtitle = canPick ? `${viewing ?? t('All warehouses', 'सबै गोदाम')}, ${today}` : own ? `${own}, ${today}` : today;
  const items = notices.data ?? [];
  const bellLabel = items.length ? t(`Reminders: ${items.length} need attention`, `सूचना: ${items.length} वटामा ध्यान दिनुपर्छ`) : t('Reminders: nothing needs attention', 'सूचना: ध्यान दिनुपर्ने केही छैन');
  const options = [{ id: '', name: t('All warehouses', 'सबै गोदाम') }, ...me.warehouses];
  return <>
    <Header back={false} large titleSize="title" title={me.company.name} subtitle={subtitle} actions={<View style={{ flexDirection: 'row' }}>
      {canPick && <IconButton label={t(`Viewing ${viewing ?? 'all warehouses'}. Change warehouse`, `${viewing ?? 'सबै गोदाम'} हेर्दै। गोदाम बदल्नुहोस्`)} onPress={() => setPicking(true)}>
        <Warehouse size={22} color={warehouse ? colors.forest : colors.ink}/>
      </IconButton>}
      <IconButton label={bellLabel} badge={items.length} onPress={() => router.push('/notifications')}><Bell size={22} color={colors.ink}/></IconButton>
    </View>}/>
    {canPick && <Sheet visible={picking} onClose={() => setPicking(false)} title={t('Show figures for', 'कुन गोदामको हिसाब हेर्ने')}>
      <View style={{ paddingBottom: space.sm }}>
        {options.map(o => <Pressable key={o.id || 'all'} accessibilityRole="button" accessibilityState={{ selected: o.id === warehouse }}
          onPress={() => { setWarehouse(o.id); setPicking(false); }}
          style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? colors.paper3 : 'transparent' })}>
          <Txt weight={o.id === warehouse ? 'semibold' : 'regular'} style={{ flex: 1 }}>{o.name}</Txt>
          {o.id === warehouse && <Check size={20} color={colors.forest}/>}
        </Pressable>)}
      </View>
    </Sheet>}
  </>;
}
