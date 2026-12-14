import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { send, type Warehouse } from '../../lib/api';
import { refreshCompany, useApp, useData } from '../../lib/session';
import { Button, Card, Empty, ErrorNotice, Field, Header, IconButton, Notice, QueryView, Row, Screen, Sheet, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { canAddWarehouse } from '../../features/stock/model';

export default function Warehouses() {
  const { t, me, colors, warehouse: viewing } = useApp();
  const query = useData<Warehouse[]>('/warehouses');
  const [adding, setAdding] = useState(false);
  const canAdd = canAddWarehouse(me);
  const mine = me.warehouse_id ? me.warehouses.find(w => w.id === me.warehouse_id)?.name ?? query.data?.find(w => w.id === me.warehouse_id)?.name : null;

  return <>
    <Header title={t('Warehouses', 'गोदामहरू')} subtitle={query.data ? t(`${query.data.length} in this company`, `यो कम्पनीमा ${query.data.length}`) : undefined}
      actions={canAdd ? <IconButton label={t('Add warehouse', 'गोदाम थप्नुहोस्')} onPress={() => setAdding(true)}><Plus size={24} color={colors.forest}/></IconButton> : undefined}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      {mine ? <Notice>{t(`You work in ${mine}. The stock and transactions you see are for this warehouse only.`, `तपाईं ${mine} मा काम गर्नुहुन्छ। तपाईंले देख्ने मौज्दात र कारोबार यही गोदामको मात्र हो।`)}</Notice> : null}
      <QueryView query={query}>{list => list.length
        ? <Card style={{ paddingVertical: space.xs }}>{list.map((w, i) => <Row key={w.id} title={w.name} detail={w.branch} last={i === list.length - 1}
            rightDetail={w.id === me.warehouse_id ? t('You work here', 'तपाईंको गोदाम') : w.id === viewing ? t('Viewing now', 'अहिले हेर्दै') : undefined}
            tone={w.id === me.warehouse_id || w.id === viewing ? 'success' : undefined}/>)}</Card>
        : <Empty title={t('No warehouses yet', 'अहिलेसम्म गोदाम छैन')}
            description={canAdd ? t('Add the shop or godown where you keep stock. Every stock movement belongs to one.', 'मौज्दात राख्ने पसल वा गोदाम थप्नुहोस्। हरेक मौज्दात कुनै एक गोदाममा हुन्छ।') : t('The owner or accountant adds warehouses.', 'मालिक वा लेखापालले गोदाम थप्छन्।')}
            action={canAdd ? <Button title={t('Add warehouse', 'गोदाम थप्नुहोस्')} onPress={() => setAdding(true)}/> : undefined}/>}</QueryView>
      {canAdd && query.data && query.data.length > 0 && <Txt size="small" color={colors.muted}>{t('Assign staff to a warehouse in Settings > Team.', 'कर्मचारीलाई गोदाम सेटिङ > टिममा तोक्नुहोस्।')}</Txt>}
    </Screen>
    {canAdd && <AddWarehouse visible={adding} onClose={() => setAdding(false)}/>}
  </>;
}

function AddWarehouse({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('Main branch');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Same limits as api/schemas.py WarehouseIn.
  const nameProblem = name.trim().length < 2 ? t('Enter a name of at least 2 characters.', 'कम्तीमा २ अक्षरको नाम लेख्नुहोस्।') : undefined;
  const branchProblem = branch.trim().length < 2 ? t('Enter a branch of at least 2 characters.', 'कम्तीमा २ अक्षरको शाखा लेख्नुहोस्।') : undefined;
  const close = () => { setName(''); setBranch('Main branch'); setTried(false); setError(null); onClose(); };

  async function save() {
    setTried(true);
    if (nameProblem || branchProblem || busy) return;
    setBusy(true); setError(null);
    try {
      await send('/warehouses', { name: name.trim(), branch: branch.trim() });
      await refreshCompany(cache, me.tenant_id);
      cache.invalidateQueries({ queryKey: ['me'] });
      close();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  return <Sheet visible={visible} onClose={close} title={t('Add warehouse', 'गोदाम थप्नुहोस्')}>
    <View style={{ paddingHorizontal: 16, gap: space.md, paddingBottom: space.md }}>
      <Field label={t('Warehouse name', 'गोदामको नाम')} value={name} onChangeText={setName} maxLength={120} autoFocus error={tried ? nameProblem : undefined}
        hint={t('For example: Main shop, Kalimati godown.', 'जस्तै: मुख्य पसल, कालिमाटी गोदाम।')}/>
      <Field label={t('Branch', 'शाखा')} value={branch} onChangeText={setBranch} maxLength={120} error={tried ? branchProblem : undefined}/>
      <ErrorNotice error={error}/>
      <Button title={t('Save warehouse', 'गोदाम राख्नुहोस्')} busy={busy} onPress={save}/>
    </View>
  </Sheet>;
}
