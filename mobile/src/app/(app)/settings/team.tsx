import { useState } from 'react';
import { roleLabel } from '../../../lib/kinds';
import { useApp, useData } from '../../../lib/session';
import { Button, Card, Empty, Header, Notice, QueryView, Row, Screen, SearchBox, Txt, useDebounced } from '../../../ui/kit';
import { NotAllowed } from '../../../features/settings/shared';
import { AddMemberSheet, MemberSheet, type Member } from '../../../features/settings/team';

export default function Team() {
  const { t, me, colors } = useApp();
  const query = useData<Member[]>('/users', me.role === 'Owner');
  const [managing, setManaging] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search).trim().toLowerCase();
  if (me.role !== 'Owner') return <NotAllowed title={t('Team and roles', 'टोली र भूमिका')} who={t('the Owner', 'मालिक')}/>;

  const warehouseName = (id?: string | null) => id ? me.warehouses.find(w => w.id === id)?.name : undefined;
  const role = (r: string) => t(...(roleLabel[r] ?? [r, r]));

  return <>
    <Header title={t('Team and roles', 'टोली र भूमिका')} subtitle={query.data ? t(`${query.data.filter(m => m.active).length} active`, `${query.data.filter(m => m.active).length} सक्रिय`) : undefined}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      {added ? <Notice tone="success">{t(`${added} was added. Give them the temporary password in person.`, `${added} थपियो। अस्थायी पासवर्ड व्यक्तिगत रूपमा दिनुहोस्।`)}</Notice> : null}
      <QueryView query={query}>{all => {
        const rows = all.filter(m => !q || `${m.name} ${m.email} ${m.role}`.toLowerCase().includes(q))
          .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
        return <>
          {all.length > 6 && <SearchBox value={search} onChange={setSearch} placeholder={t('Search by name, email or role', 'नाम, इमेल वा भूमिकाले खोज्नुहोस्')}/>}
          {all.length <= 1
            ? <Empty title={t('Just you so far', 'अहिलेसम्म तपाईं मात्र')} description={t('Add the people who bill at the counter, keep the books or run the store room. Each gets their own login.', 'काउन्टरमा बिल गर्ने, लेखा राख्ने वा गोदाम हेर्ने मानिस थप्नुहोस्। हरेकको आफ्नै लगइन हुन्छ।')}/>
            : null}
          {rows.length === 0 && all.length > 1
            ? <Txt color={colors.muted}>{t(`No team member matches “${search}”.`, `“${search}” सँग मिल्ने सदस्य छैन।`)}</Txt>
            : <Card>
              {rows.map((m, i) => {
                const you = m.id === me.id;
                const where = warehouseName(m.warehouse_id);
                return <Row key={m.id} last={i === rows.length - 1}
                  title={you ? t(`${m.name} (you)`, `${m.name} (तपाईं)`) : m.name}
                  detail={[m.email, where].filter(Boolean).join('\n')}
                  right={role(m.role)} rightDetail={m.active ? undefined : t('Inactive', 'निष्क्रिय')} tone={m.active ? undefined : 'warning'}
                  onPress={you ? undefined : () => setManaging(m)}
                  accessibilityLabel={`${m.name}, ${role(m.role)}${m.active ? '' : ', ' + t('Inactive', 'निष्क्रिय')}`}/>;
              })}
            </Card>}
          <Txt size="small" color={colors.muted}>{t('Your own role and password are changed under My account, or by another Owner.', 'आफ्नै भूमिका र पासवर्ड मेरो खातामा वा अर्को मालिकले बदल्न सकिन्छ।')}</Txt>
          <Button title={t('Add a team member', 'टोली सदस्य थप्नुहोस्')} onPress={() => setAdding(true)}/>
        </>;
      }}</QueryView>
    </Screen>
    <MemberSheet member={managing} onClose={() => setManaging(null)}/>
    <AddMemberSheet visible={adding} onClose={() => setAdding(false)} onAdded={m => { setAdding(false); setAdded(m.name); }}/>
  </>;
}
