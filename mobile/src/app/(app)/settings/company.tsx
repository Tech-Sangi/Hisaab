import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useApp } from '../../../lib/session';
import { Button, Card, ErrorNotice, Field, Header, Notice, Screen, SectionTitle, SwitchRow, Txt } from '../../../ui/kit';
import { radius, space } from '../../../ui/theme';
import { NotAllowed, useCompanySave } from '../../../features/settings/shared';

type CompanyIn = { name: string; pan: string; address: string; phone: string; email: string; invoice_note: string; vat_registered: boolean };

/* Simple or Advanced: shows at once, goes back to the saved choice if the server refuses. */
function AccountingStyle() {
  const { t, me, colors } = useApp();
  const saved = me.company.advanced_accounting === true;
  const [advanced, setAdvanced] = useState(saved);
  const save = useCompanySave<{ advanced: boolean }>('/company/accounting-style');
  const options: [boolean, string, string, string, string][] = [
    [false, 'Simple (recommended)', 'सरल (सिफारिस गरिएको)', 'Cash, QR payments, expenses and who owes what. Best for shops.', 'नगद, QR भुक्तानी, खर्च र कसले कति तिर्न बाँकी। पसलका लागि उत्तम।'],
    [true, 'Advanced', 'विस्तृत', 'Adds journal entries, bank balance and reconciliation, trial balance and balance sheet. For firms with an accountant.', 'जर्नल, बैंक मौज्दात र मिलान, सन्तुलन परीक्षण र वासलात थपिन्छ। लेखापाल भएका फर्मका लागि।'],
  ];
  const choose = (value: boolean) => {
    if (value === advanced || save.isPending) return;
    setAdvanced(value);
    save.mutate({ advanced: value }, { onError: () => setAdvanced(saved) });
  };
  return <Card>
    <SectionTitle title={t('Accounting style', 'लेखा शैली')}/>
    <Txt size="small" color={colors.muted}>{t('Applies to everyone in your company, on the phone and the website.', 'तपाईंको कम्पनीका सबैलाई, फोन र वेबसाइट दुवैमा लागू हुन्छ।')}</Txt>
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {options.map(([value, en, ne, den, dne]) => {
        const on = advanced === value;
        return <Pressable key={en} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: save.isPending }} disabled={save.isPending} onPress={() => choose(value)}
          style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, padding: space.md, minHeight: 56, borderRadius: radius.md, borderWidth: on ? 2 : 1, borderColor: on ? colors.forest : colors.rule2, backgroundColor: on ? colors.mint : colors.card, opacity: pressed ? 0.8 : 1 })}>
          <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? colors.forest : colors.rule2, backgroundColor: on ? colors.forest : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
            {on && <Check size={14} color={colors.onForest}/>}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt weight="semibold">{t(en, ne)}</Txt>
            <Txt size="small" color={colors.muted}>{t(den, dne)}</Txt>
          </View>
        </Pressable>;
      })}
    </View>
    <ErrorNotice error={save.error}/>
    {save.isSuccess && <Notice tone="success">{t('Accounting style saved.', 'लेखा शैली सुरक्षित भयो।')}</Notice>}
  </Card>;
}

function Details() {
  const { t, me } = useApp();
  const c = me.company;
  const [form, setForm] = useState<CompanyIn>({ name: c.name, pan: c.pan || '', address: c.address || '', phone: c.phone || '', email: c.email || '', invoice_note: c.invoice_note || '', vat_registered: c.vat_registered });
  const [tried, setTried] = useState(false);
  const save = useCompanySave<CompanyIn>('/company');
  const set = <K extends keyof CompanyIn>(key: K) => (value: CompanyIn[K]) => { setForm(f => ({ ...f, [key]: value })); if (save.isSuccess) save.reset(); };
  const problems = {
    name: form.name.trim().length < 2 ? t('Enter the company name (at least 2 letters).', 'कम्पनीको नाम लेख्नुहोस् (कम्तीमा २ अक्षर)।') : '',
    pan: form.pan && !/^\d{9}$/.test(form.pan) ? t('PAN is 9 digits. Leave it empty if you don’t have one.', 'PAN ९ अङ्कको हुन्छ। छैन भने खाली छोड्नुहोस्।') : '',
    email: form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? t('Check the email address.', 'इमेल ठेगाना जाँच्नुहोस्।') : '',
  };
  const valid = !problems.name && !problems.pan && !problems.email;
  const submit = () => {
    setTried(true);
    if (!valid) return;
    save.mutate({ ...form, name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), email: form.email.trim(), invoice_note: form.invoice_note.trim() });
  };
  return <Card>
    <SectionTitle title={t('Company details', 'कम्पनी विवरण')}/>
    <Field label={t('Company name', 'कम्पनी नाम')} value={form.name} onChangeText={set('name')} maxLength={180} error={tried ? problems.name : undefined}/>
    <Field label="PAN" value={form.pan} onChangeText={v => set('pan')(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={9} error={tried ? problems.pan : undefined}/>
    <Field label={t('Address', 'ठेगाना')} value={form.address} onChangeText={set('address')} maxLength={300}/>
    <Field label={t('Phone', 'फोन')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={40}/>
    <Field label={t('Email', 'इमेल')} value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} error={tried ? problems.email : undefined}/>
    <Field label={t('Note printed on invoices', 'बीजकमा छापिने टिप्पणी')} value={form.invoice_note} onChangeText={set('invoice_note')} multiline numberOfLines={3} maxLength={600} style={{ minHeight: 84 }}
      placeholder={t('e.g. Bank: Nabil Bank, A/C 0123456789. Goods once printed cannot be returned.', 'जस्तै: बैंक खाता, फिर्ता नीति')}
      hint={t(`Bank details, payment terms or a thank-you line. ${600 - form.invoice_note.length} characters left.`, `बैंक विवरण, भुक्तानी सर्त वा धन्यवाद। ${600 - form.invoice_note.length} अक्षर बाँकी।`)}/>
    <SwitchRow label={t('Company is VAT registered', 'कम्पनी VAT मा दर्ता छ')} value={form.vat_registered} onChange={set('vat_registered')}
      hint={t('This doesn’t turn on tax billing. IRD verification is a separate step.', 'यसले कर बीजक खोल्दैन। IRD प्रमाणीकरण छुट्टै चरण हो।')}/>
    <ErrorNotice error={save.error}/>
    {save.isSuccess && <Notice tone="success">{t('Company details saved.', 'कम्पनी विवरण सुरक्षित भयो।')}</Notice>}
    <Button title={t('Save company details', 'कम्पनी विवरण राख्नुहोस्')} busy={save.isPending} onPress={submit}/>
  </Card>;
}

export default function CompanySettings() {
  const { t, me } = useApp();
  if (me.role !== 'Owner') return <NotAllowed title={t('Company details', 'कम्पनी विवरण')} who={t('the Owner', 'मालिक')}/>;
  return <>
    <Header title={t('Company details', 'कम्पनी विवरण')} subtitle={me.company.name}/>
    <Screen keyboard>
      <Details/>
      <AccountingStyle/>
    </Screen>
  </>;
}
