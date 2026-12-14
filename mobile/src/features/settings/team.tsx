import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, send } from '../../lib/api';
import { roleLabel } from '../../lib/kinds';
import { refreshCompany, useApp } from '../../lib/session';
import { Button, Divider, ErrorNotice, Field, Notice, PasswordField, Select, Sheet, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { confirmAction, ROLES, STAFF_ROLES } from './shared';

export type Member = { id: string; name: string; email: string; role: string; active: boolean; warehouse_id?: string | null };

const roleHelp: Record<string, [string, string]> = {
  Owner: ['Everything, including team, company settings and the activity log.', 'सबै कुरा, टोली, कम्पनी सेटिङ र गतिविधि अभिलेख सहित।'],
  Accountant: ['Keeps the books: all transactions, reports and backups.', 'लेखा राख्छ: सबै कारोबार, प्रतिवेदन र ब्याकअप।'],
  Sales: ['Customers and sales: invoices, quotations, receipts.', 'ग्राहक र बिक्री: बीजक, मूल्य प्रस्ताव, प्राप्ति।'],
  Warehouse: ['Stock in and out, without costs or money.', 'सामान आउने-जाने, लागत र रकमबिना।'],
  Viewer: ['Reads reports and records, changes nothing.', 'प्रतिवेदन र अभिलेख हेर्छ, केही बदल्दैन।'],
};

export function useRoleOptions() {
  const { t } = useApp();
  return ROLES.map(r => ({ value: r, label: t(...roleLabel[r]), detail: t(...roleHelp[r]) }));
}

export function useWarehouseOptions() {
  const { t, me } = useApp();
  return [{ value: '', label: t('All warehouses', 'सबै गोदाम') }, ...me.warehouses.map(w => ({ value: w.id, label: w.name }))];
}

/* One team member: role, warehouse, access and a temporary password. The server refuses removing the last Owner. */
export function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  return <Sheet visible={!!member} onClose={onClose} title={member?.name ?? ''} full>
    {member && <MemberForm key={member.id} member={member}/>}
  </Sheet>;
}

function MemberForm({ member }: { member: Member }) {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const [current, setCurrent] = useState(member);
  const [role, setRole] = useState(member.role);
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const roleOptions = useRoleOptions();
  const warehouseOptions = useWarehouseOptions();
  const refresh = () => refreshCompany(cache, me.tenant_id);
  const update = useMutation({
    mutationFn: (data: { role?: string; active?: boolean; warehouse_id?: string | null }) => api<Member>(`/users/${member.id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: data => { setCurrent(data); setRole(data.role); refresh(); },
  });
  const reset = useMutation({
    mutationFn: () => send<{ signed_out: boolean }>(`/users/${member.id}/password`, { password }),
    onSuccess: () => { setPassword(''); setTried(false); refresh(); },
  });
  const staff = STAFF_ROLES.includes(current.role);

  async function toggleActive() {
    if (current.active) {
      const ok = await confirmAction(t(`Deactivate ${member.name}?`, `${member.name} लाई निष्क्रिय गर्ने?`),
        t('They are signed out everywhere and can’t sign in. Their posted records stay unchanged. You can reactivate them later.', 'उहाँ सबै ठाउँबाट साइन आउट हुनुहुन्छ र साइन इन गर्न सक्नुहुन्न। प्रविष्ट अभिलेख यथावत् रहन्छन्। पछि फेरि सक्रिय गर्न सकिन्छ।'),
        t('Deactivate', 'निष्क्रिय गर्नुहोस्'), t('Cancel', 'रद्द'));
      if (!ok) return;
    }
    update.mutate({ active: !current.active });
  }

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md }}>
    <Txt color={colors.muted}>{member.email}</Txt>
    {!current.active && <Notice tone="warning">{t('This account is inactive and can’t sign in.', 'यो खाता निष्क्रिय छ र साइन इन गर्न सक्दैन।')}</Notice>}

    <Select label={t('Role', 'भूमिका')} value={role} options={roleOptions} onChange={v => { setRole(v); update.reset(); }}/>
    <Button variant="quiet" title={t('Save role', 'भूमिका राख्नुहोस्')} disabled={role === current.role} busy={update.isPending && update.variables?.role !== undefined} onPress={() => update.mutate({ role })}/>

    {me.warehouses.length > 1 && staff && <Select label={t('Works in', 'काम गर्ने गोदाम')} value={current.warehouse_id ?? ''} options={warehouseOptions} disabled={update.isPending}
      hint={t('Staff held to one warehouse only see and record that warehouse.', 'एउटा गोदाममा सीमित कर्मचारीले त्यही गोदाम मात्र देख्छन् र लेख्छन्।')}
      onChange={v => update.mutate({ warehouse_id: v || null })}/>}

    <ErrorNotice error={update.error}/>
    {update.isSuccess && <Notice tone="success">{t('Changes saved.', 'परिवर्तन राखियो।')}</Notice>}

    <Divider/>
    <Txt size="heading" weight="bold" accessibilityRole="header">{t('Access', 'पहुँच')}</Txt>
    <Txt size="small">{current.active
      ? t('Deactivating signs this person out everywhere and blocks sign-in. Their posted records stay unchanged.', 'निष्क्रिय गर्दा यो व्यक्ति सबै ठाउँबाट बाहिरिन्छ र साइन इन रोकिन्छ। प्रविष्ट अभिलेख यथावत् रहन्छन्।')
      : t('Reactivating lets them sign in again with their last password.', 'पुनः सक्रिय गर्दा पछिल्लो पासवर्डले फेरि साइन इन गर्न सक्नुहुन्छ।')}</Txt>
    <Button variant={current.active ? 'quiet' : 'primary'} title={current.active ? t('Deactivate account', 'खाता निष्क्रिय गर्नुहोस्') : t('Reactivate account', 'खाता पुनः सक्रिय गर्नुहोस्')}
      busy={update.isPending && update.variables?.active !== undefined} onPress={toggleActive}/>

    <Divider/>
    <Txt size="heading" weight="bold" accessibilityRole="header">{t('Set a temporary password', 'अस्थायी पासवर्ड राख्नुहोस्')}</Txt>
    <PasswordField label={t('Temporary password', 'अस्थायी पासवर्ड')} value={password} onChangeText={v => { setPassword(v); reset.reset(); }} autoComplete="new-password" maxLength={128}
      hint={t('At least 12 characters. Tell them in person or by phone, then ask them to change it under Settings, My account.', 'कम्तीमा १२ अक्षर। व्यक्तिगत रूपमा वा फोनबाट भन्नुहोस्, त्यसपछि सेटिङ, मेरो खातामा बदल्न भन्नुहोस्।')}
      error={tried && password.length < 12 ? t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर राख्नुहोस्।') : undefined}/>
    <ErrorNotice error={reset.error}/>
    {reset.isSuccess && <Notice tone="success">{t('Password set. They were signed out of all devices.', 'पासवर्ड राखियो। सबै उपकरणबाट साइन आउट गरियो।')}</Notice>}
    <Button variant="quiet" title={t('Set password', 'पासवर्ड राख्नुहोस्')} busy={reset.isPending} onPress={() => { setTried(true); if (password.length >= 12) reset.mutate(); }}/>
  </ScrollView>;
}

type NewMember = { name: string; email: string; password: string; role: string; warehouse_id: string };

/* Add someone to the team with a temporary password the Owner hands over in person. */
export function AddMemberSheet({ visible, onClose, onAdded }: { visible: boolean; onClose: () => void; onAdded: (m: Member) => void }) {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const blank: NewMember = { name: '', email: '', password: '', role: 'Sales', warehouse_id: '' };
  const [form, setForm] = useState<NewMember>(blank);
  const [tried, setTried] = useState(false);
  const roleOptions = useRoleOptions();
  const warehouseOptions = useWarehouseOptions();
  const create = useMutation({
    mutationFn: () => send<Member>('/users', {
      name: form.name.trim(), email: form.email.trim().toLowerCase(), password: form.password, role: form.role,
      warehouse_id: STAFF_ROLES.includes(form.role) && form.warehouse_id ? form.warehouse_id : null,
    }),
    onSuccess: async data => { await refreshCompany(cache, me.tenant_id); setForm(blank); setTried(false); onAdded({ ...data, active: true }); },
  });
  const set = (key: keyof NewMember) => (v: string) => { setForm(f => ({ ...f, [key]: v })); if (create.isError) create.reset(); };
  const problems = {
    name: form.name.trim().length < 2 ? t('Enter their full name.', 'पूरा नाम लेख्नुहोस्।') : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? t('Enter an email address they can sign in with.', 'साइन इन गर्ने इमेल ठेगाना लेख्नुहोस्।') : '',
    password: form.password.length < 12 ? t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर राख्नुहोस्।') : '',
  };
  const valid = !problems.name && !problems.email && !problems.password;
  return <Sheet visible={visible} onClose={onClose} title={t('Add a team member', 'टोली सदस्य थप्नुहोस्')} full>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md }}>
      <Field label={t('Full name', 'पूरा नाम')} value={form.name} onChangeText={set('name')} maxLength={120} autoCapitalize="words" error={tried ? problems.name : undefined}/>
      <Field label={t('Email address', 'इमेल ठेगाना')} value={form.email} onChangeText={set('email')} maxLength={254} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={tried ? problems.email : undefined}/>
      <Select label={t('Role', 'भूमिका')} value={form.role} options={roleOptions} onChange={set('role')}/>
      {me.warehouses.length > 1 && STAFF_ROLES.includes(form.role) && <Select label={t('Works in', 'काम गर्ने गोदाम')} value={form.warehouse_id} options={warehouseOptions} onChange={set('warehouse_id')}
        hint={t('Choose one to hold them to that warehouse.', 'एउटा छान्दा उहाँ त्यही गोदाममा सीमित हुनुहुन्छ।')}/>}
      <PasswordField label={t('Temporary password', 'अस्थायी पासवर्ड')} value={form.password} onChangeText={set('password')} autoComplete="new-password" maxLength={128}
        hint={t('At least 12 characters. Tell them in person; they can change it under My account.', 'कम्तीमा १२ अक्षर। व्यक्तिगत रूपमा भन्नुहोस्; मेरो खातामा बदल्न सक्नुहुन्छ।')} error={tried ? problems.password : undefined}/>
      <Txt size="small" color={colors.muted}>{t('Only you can add people. They sign in on the phone or the website with this email and password.', 'तपाईंले मात्र सदस्य थप्न सक्नुहुन्छ। उहाँले यही इमेल र पासवर्डले फोन वा वेबसाइटमा साइन इन गर्नुहुन्छ।')}</Txt>
      <ErrorNotice error={create.error}/>
      <Button title={t('Add team member', 'सदस्य थप्नुहोस्')} busy={create.isPending} onPress={() => { setTried(true); if (valid) create.mutate(); }}/>
    </ScrollView>
  </Sheet>;
}
