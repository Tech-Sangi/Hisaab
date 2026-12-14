import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, send, type Contact } from '../../../lib/api';
import { refreshCompany, useApp, useData } from '../../../lib/session';
import { Button, ErrorNotice, Field, Header, Notice, QueryView, Screen, Select, type InputRef } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { canAddContact, canEditContact, isWalkIn, kindName, toBody, validate, type ContactErrors, type ContactForm, type ContactKind } from '../../../features/contacts/model';

export default function EditContact() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { t, me } = useApp();
  const list = useData<Contact[]>('/contacts', !!id);

  if (!id) {
    if (!canAddContact(me)) return <Blocked title={t('Add contact', 'सम्पर्क थप्नुहोस्')} message={t('Your role can look at contacts but not add them. Ask the owner if you need to.', 'तपाईंको भूमिकाले सम्पर्क हेर्न मात्र मिल्छ। चाहिए मालिकलाई सोध्नुहोस्।')}/>;
    const start: ContactKind = me.role === 'Sales' ? 'customer' : kind === 'supplier' || kind === 'both' ? kind : 'customer';
    return <ContactEditor start={{ name: '', kind: start, pan: '', phone: '', email: '', address: '', credit_days: '30' }}/>;
  }
  if (!list.data) return <><Header title={t('Edit contact', 'सम्पर्क सम्पादन')}/><Screen><QueryView query={list}>{() => null}</QueryView></Screen></>;
  return <QueryView query={list}>
    {rows => {
      const contact = rows.find(c => c.id === id);
      if (!contact) return <Blocked title={t('Edit contact', 'सम्पर्क सम्पादन')} message={t('This contact was not found. It may belong to another company.', 'यो सम्पर्क भेटिएन। यो अर्को कम्पनीको हुन सक्छ।')}/>;
      if (!canEditContact(me, contact.kind)) return <Blocked title={contact.name} message={me.role === 'Sales' ? t('Sales staff can edit customers only.', 'बिक्री कर्मचारीले ग्राहक मात्र सम्पादन गर्न सक्छन्।') : t('Your role can look at contacts but not change them.', 'तपाईंको भूमिकाले सम्पर्क हेर्न मात्र मिल्छ।')}/>;
      return <ContactEditor contact={contact} start={{
        name: contact.name, kind: contact.kind as ContactKind, pan: contact.pan ?? '', phone: contact.phone ?? '', email: contact.email ?? '',
        address: contact.address ?? '', credit_days: String(contact.credit_days ?? 30),
      }}/>;
    }}
  </QueryView>;
}

function Blocked({ title, message }: { title: string; message: string }) {
  const { t } = useApp();
  return <><Header title={title}/><Screen><Notice tone="warning">{message}</Notice><Button variant="quiet" title={t('Go back', 'पछाडि जानुहोस्')} onPress={() => router.back()}/></Screen></>;
}

function ContactEditor({ contact, start }: { contact?: Contact; start: ContactForm }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const [form, setForm] = useState<ContactForm>(start);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const walkIn = isWalkIn(contact);
  const salesOnly = me.role === 'Sales';
  const editing = !!contact;
  const refs = { phone: useRef<InputRef>(null), pan: useRef<InputRef>(null), email: useRef<InputRef>(null), address: useRef<InputRef>(null), days: useRef<InputRef>(null) };

  // After the first save attempt, errors follow the typing so they clear as soon as the field is right.
  const set = (key: keyof ContactForm) => (value: string) => {
    const next = { ...form, [key]: value };
    setForm(next);
    if (tried) setErrors(validate(next, t, walkIn));
  };

  const save = async () => {
    setTried(true);
    const found = validate(form, t, walkIn);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true); setError(null);
    try {
      const body = toBody(walkIn ? { ...form, name: contact!.name, kind: 'customer' } : form);
      if (editing) await api(`/contacts/${contact!.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await send('/contacts', body);
      await refreshCompany(cache, me.tenant_id);
      router.back();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  const kinds: { value: ContactKind; label: string }[] = salesOnly
    ? [{ value: 'customer', label: kindName('customer', t) }]
    : (['customer', 'supplier', 'both'] as ContactKind[]).map(k => ({ value: k, label: kindName(k, t) }));

  return <>
    <Header title={editing ? t('Edit contact', 'सम्पर्क सम्पादन') : t('Add contact', 'सम्पर्क थप्नुहोस्')} subtitle={editing ? contact!.name : undefined}/>
    <Screen keyboard footer={<View style={{ padding: space.lg, paddingTop: space.sm }}>
      <Button title={editing ? t('Save changes', 'परिवर्तन राख्नुहोस्') : t('Save contact', 'सम्पर्क राख्नुहोस्')} busy={saving} onPress={save}/>
    </View>}>
      {walkIn && <Notice>{t('Counter sales use this customer, so its name and type stay as they are.', 'काउन्टर बिक्रीले यो ग्राहक प्रयोग गर्छ, त्यसैले नाम र प्रकार बदलिँदैन।')}</Notice>}
      <Field label={t('Contact name', 'सम्पर्क नाम')} value={form.name} onChangeText={set('name')} error={errors.name} editable={!walkIn && !saving}
        maxLength={180} autoCapitalize="words" autoFocus={!editing} returnKeyType="next" onSubmitEditing={() => refs.phone.current?.focus()}/>
      <Select label={t('Contact type', 'सम्पर्क प्रकार')} value={form.kind} options={kinds} onChange={v => set('kind')(v)} disabled={walkIn || salesOnly || saving}
        hint={salesOnly ? t('Sales staff add customers only.', 'बिक्री कर्मचारीले ग्राहक मात्र थप्न सक्छन्।')
          : editing && !walkIn ? t('Once a contact has transactions, its type can only change to Customer and supplier.', 'कारोबार भइसकेको सम्पर्कको प्रकार “ग्राहक र आपूर्तिकर्ता” मा मात्र बदलिन्छ।') : undefined}/>
      <Field ref={refs.phone} label={t('Phone (optional)', 'फोन (ऐच्छिक)')} value={form.phone} onChangeText={set('phone')} error={errors.phone} editable={!saving}
        keyboardType="phone-pad" maxLength={40} autoComplete="off" returnKeyType="next" onSubmitEditing={() => refs.pan.current?.focus()}/>
      <Field ref={refs.pan} label={t('PAN (optional)', 'PAN (ऐच्छिक)')} value={form.pan} onChangeText={v => set('pan')(v.replace(/\D/g, ''))} error={errors.pan} editable={!saving}
        hint={t('9 digits, as printed on their bills.', 'उनीहरूको बीजकमा छापिएको ९ अङ्क।')} keyboardType="number-pad" maxLength={9} returnKeyType="next" onSubmitEditing={() => refs.email.current?.focus()}/>
      <Field ref={refs.email} label={t('Email (optional)', 'इमेल (ऐच्छिक)')} value={form.email} onChangeText={set('email')} error={errors.email} editable={!saving}
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} returnKeyType="next" onSubmitEditing={() => refs.address.current?.focus()}/>
      <Field ref={refs.address} label={t('Address (optional)', 'ठेगाना (ऐच्छिक)')} value={form.address} onChangeText={set('address')} error={errors.address} editable={!saving}
        maxLength={300} returnKeyType="next" onSubmitEditing={() => refs.days.current?.focus()}/>
      <Field ref={refs.days} label={t('Credit days', 'उधारो दिन')} value={form.credit_days} onChangeText={v => set('credit_days')(v.replace(/\D/g, ''))} error={errors.credit_days} editable={!saving}
        hint={t('Days they have to pay an invoice, from 0 to 365. 0 means pay on the spot.', 'बीजक तिर्न पाउने दिन, ० देखि ३६५। ० भए तुरुन्त तिर्नुपर्छ।')} keyboardType="number-pad" maxLength={3} returnKeyType="done" onSubmitEditing={save}/>
      <ErrorNotice error={error}/>
    </Screen>
  </>;
}
