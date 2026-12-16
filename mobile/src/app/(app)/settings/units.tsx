import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useApp } from '../../../lib/session';
import { Button, Card, ErrorNotice, Field, Header, IconButton, Notice, Screen, SectionTitle, Select, Txt } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { NotAllowed, useCompanySave } from '../../../features/settings/shared';

// Pricing by size uses these, so the server keeps them in every list.
const AREA_UNITS = ['sq ft', 'sq m'];

export default function Units() {
  const { t, me, colors } = useApp();
  const [units, setUnits] = useState<string[]>(me.company.units);
  const [fallback, setFallback] = useState(me.company.default_unit);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState('');
  const save = useCompanySave<{ units: string[]; default_unit: string }>('/company/units');
  if (me.role !== 'Owner') return <NotAllowed title={t('Units', 'एकाइहरू')} who={t('the Owner', 'मालिक')}/>;

  const changed = units.join('\n') !== me.company.units.join('\n') || fallback !== me.company.default_unit;
  function add() {
    const unit = typed.split(/\s+/).filter(Boolean).join(' ');
    if (!unit) return;
    if (units.some(u => u.toLowerCase() === unit.toLowerCase())) { setProblem(t(`“${unit}” is already in the list.`, `“${unit}” पहिले नै सूचीमा छ।`)); return; }
    if (units.length >= 60) { setProblem(t('The list can hold 60 units. Remove one you don’t use first.', 'सूचीमा ६० एकाइसम्म मात्र। पहिले नचल्ने एकाइ हटाउनुहोस्।')); return; }
    setUnits([...units, unit]); setTyped(''); setProblem(''); save.reset();
  }

  return <>
    <Header title={t('Units', 'एकाइहरू')} subtitle={t(`${units.length} in the list`, `सूचीमा ${units.length}`)}/>
    <Screen keyboard footer={<View style={{ padding: space.lg, backgroundColor: colors.paper, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule2 }}>
      <Button title={t('Save units', 'एकाइ राख्नुहोस्')} disabled={!changed} busy={save.isPending}
        onPress={() => save.mutate({ units, default_unit: fallback }, { onSuccess: data => { setUnits(data.company.units); setFallback(data.company.default_unit); } })}/>
    </View>}>
      <Txt color={colors.ink2}>{t('The units you buy and sell in. Products pick their base unit and pack unit from this list.', 'तपाईंले किनबेच गर्ने एकाइ। वस्तुको आधार र प्याक एकाइ यही सूचीबाट छानिन्छ।')}</Txt>
      <Card>
        {units.map((unit, i) => {
          const locked = AREA_UNITS.includes(unit);
          const isDefault = unit === fallback;
          return <View key={unit} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: space.sm, borderBottomWidth: i === units.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule }}>
            <Txt weight="medium" style={{ flex: 1 }}>{unit}</Txt>
            {locked ? <Txt size="small" color={colors.muted}>{t('used for size pricing', 'नाप मूल्यका लागि')}</Txt>
              : isDefault ? <Txt size="small" color={colors.muted}>{t('default', 'पूर्वनिर्धारित')}</Txt>
              : <IconButton label={t(`Remove ${unit}`, `${unit} हटाउनुहोस्`)} onPress={() => { setUnits(units.filter(u => u !== unit)); save.reset(); }}><X size={18} color={colors.muted}/></IconButton>}
          </View>;
        })}
      </Card>
      <Card>
        <SectionTitle title={t('Add a unit', 'एकाइ थप्नुहोस्')}/>
        <Field label={t('Unit name', 'एकाइको नाम')} value={typed} maxLength={30} placeholder={t('e.g. quintal', 'जस्तै: क्विन्टल')} autoCapitalize="none"
          onChangeText={v => { setTyped(v); setProblem(''); }} onSubmitEditing={add} returnKeyType="done" error={problem || undefined}/>
        <Button variant="quiet" title={t('Add to the list', 'सूचीमा थप्नुहोस्')} disabled={!typed.trim()} onPress={add}/>
      </Card>
      <Card>
        <Select label={t('Default unit for new products', 'नयाँ वस्तुको पूर्वनिर्धारित एकाइ')} value={fallback} options={units.map(u => ({ value: u, label: u }))}
          onChange={v => { setFallback(v); save.reset(); }} searchable={units.length > 8}/>
      </Card>
      <Txt size="small" color={colors.muted}>{t('A unit that products still use can’t be removed; Hisaab will say which.', 'वस्तुले प्रयोग गरिरहेको एकाइ हटाउन मिल्दैन; Hisaab ले कुन हो भन्छ।')}</Txt>
      <ErrorNotice error={save.error}/>
      {save.isSuccess && !changed && <Notice tone="success">{t('Units saved.', 'एकाइ सुरक्षित भयो।')}</Notice>}
    </Screen>
  </>;
}
