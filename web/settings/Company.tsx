import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { api, send, type Me, type Warehouse } from '../api';
import { useApp, useData, refreshCompany } from '../context';
import { Button, ErrorNotice, Field, Select, Success } from '../components';
import { AREA_UNITS } from '.';

function AccountingStyle() {
  const { me, t } = useApp();
  const cache = useQueryClient();
  const saved = me.company.advanced_accounting === true;
  const [advanced, setAdvanced] = useState(saved);
  // Shows the choice at once; goes back to the saved value if the server refuses it.
  const save = useMutation({
    mutationFn: (value: boolean) =>
      api<Me>('/company/accounting-style', { method: 'PUT', body: JSON.stringify({ advanced: value }) }),
    onMutate: value => setAdvanced(value),
    onSuccess: data => cache.setQueryData(['me'], data),
    onError: () => setAdvanced(saved),
  });
  const options: [boolean, string, string, string, string][] = [
    [
      false,
      'Simple (recommended)',
      'सरल (सिफारिस गरिएको)',
      'Cash, QR payments, expenses and who owes what. Best for shops.',
      'नगद, QR भुक्तानी, खर्च र कसले कति तिर्न बाँकी। पसलका लागि उत्तम।',
    ],
    [
      true,
      'Advanced',
      'विस्तृत',
      'Adds journal entries, bank balance and reconciliation, trial balance and balance sheet. For firms with an accountant.',
      'जर्नल, बैंक मौज्दात र मिलान, सन्तुलन परीक्षण र वासलात थपिन्छ। लेखापाल भएका फर्मका लागि।',
    ],
  ];
  return (
    <section className="panel form-panel">
      <h2 id="accounting-style-label">{t('Accounting style', 'लेखा शैली')}</h2>
      <p>{t('Applies to everyone in your company.', 'तपाईंको कम्पनीका सबैलाई लागू हुन्छ।')}</p>
      <div className="style-choices" role="radiogroup" aria-labelledby="accounting-style-label">
        {options.map(([value, en, ne, den, dne]) => (
          <label key={en} className={'style-choice' + (advanced === value ? ' selected' : '')}>
            <input
              type="radio"
              name="accounting-style"
              checked={advanced === value}
              disabled={save.isPending}
              onChange={() => save.mutate(value)}
            />
            <span>
              <strong>{t(en, ne)}</strong>
              <small>{t(den, dne)}</small>
            </span>
          </label>
        ))}
      </div>
      <ErrorNotice error={save.error} />
      {save.isSuccess && <Success>{t('Accounting style saved.', 'लेखा शैली सुरक्षित भयो।')}</Success>}
    </section>
  );
}
function Units() {
  const { me, t } = useApp();
  const cache = useQueryClient();
  const [units, setUnits] = useState<string[]>(me.company.units);
  const [fallback, setFallback] = useState(me.company.default_unit);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState('');
  const save = useMutation({
    mutationFn: () =>
      api<Me>('/company/units', { method: 'PUT', body: JSON.stringify({ units, default_unit: fallback }) }),
    onSuccess: data => {
      cache.setQueryData(['me'], data);
      setUnits(data.company.units);
    },
  });
  const changed = units.join('\n') !== me.company.units.join('\n') || fallback !== me.company.default_unit;
  function add() {
    const unit = typed.split(/\s+/).filter(Boolean).join(' ');
    if (!unit) return;
    if (units.some(u => u.toLowerCase() === unit.toLowerCase())) {
      setProblem(t(`“${unit}” is already in the list.`, `“${unit}” पहिले नै सूचीमा छ।`));
      return;
    }
    setUnits([...units, unit]);
    setTyped('');
    setProblem('');
    save.reset();
  }
  return (
    <section className="panel form-panel">
      <h2 id="units-label">{t('Units', 'एकाइहरू')}</h2>
      <p>
        {t(
          'The units you buy and sell in. Products pick their base unit and pack unit from this list.',
          'तपाईंले किनबेच गर्ने एकाइ। वस्तुको आधार र प्याक एकाइ यही सूचीबाट छानिन्छ।',
        )}
      </p>
      <ul className="unit-list" aria-labelledby="units-label">
        {units.map(unit => (
          <li key={unit}>
            <span>{unit}</span>
            {AREA_UNITS.includes(unit) ? (
              <small>{t('size pricing', 'नाप मूल्य')}</small>
            ) : (
              <button
                type="button"
                className="icon-button"
                aria-label={`${t('Remove', 'हटाउनुहोस्')} ${unit}`}
                disabled={unit === fallback}
                title={
                  unit === fallback
                    ? t('This is the default unit. Choose another default to remove it.', 'यो पूर्वनिर्धारित एकाइ हो।')
                    : undefined
                }
                onClick={() => {
                  setUnits(units.filter(u => u !== unit));
                  save.reset();
                }}
              >
                <X size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="unit-add">
        <Field
          label={t('Add a unit', 'एकाइ थप्नुहोस्')}
          value={typed}
          maxLength={30}
          placeholder={t('e.g. quintal', 'जस्तै: क्विन्टल')}
          onChange={e => {
            setTyped(e.target.value);
            setProblem('');
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="button quiet" disabled={!typed.trim()} onClick={add}>
          <Plus size={15} />
          {t('Add', 'थप्नुहोस्')}
        </button>
      </div>
      {problem && <ErrorNotice error={problem} />}
      <div className="unit-default">
        <Select
          label={t('Default unit for new products', 'नयाँ वस्तुको पूर्वनिर्धारित एकाइ')}
          value={fallback}
          onChange={e => {
            setFallback(e.target.value);
            save.reset();
          }}
        >
          {units.map(unit => (
            <option key={unit}>{unit}</option>
          ))}
        </Select>
      </div>
      <ErrorNotice error={save.error} />
      {save.isSuccess && !changed && <Success>{t('Units saved.', 'एकाइ सुरक्षित भयो।')}</Success>}
      <Button className="button" disabled={!changed} busy={save.isPending} onClick={() => save.mutate()}>
        {t('Save units', 'एकाइ राख्नुहोस्')}
      </Button>
    </section>
  );
}

export function Company() {
  const { me, t } = useApp();
  const cache = useQueryClient();
  const warehouses = useData<Warehouse[]>('/warehouses');
  const save = useMutation({
    mutationFn: (data: unknown) => api<Me>('/company', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: data => {
      cache.setQueryData(['me'], data);
    },
  });
  const warehouse = useMutation({
    mutationFn: (data: unknown) => send('/warehouses', data),
    onSuccess: () => refreshCompany(cache, me.tenant_id),
  });
  return (
    <>
      <AccountingStyle />
      <section className="panel form-panel">
        <h2>{t('Company details', 'कम्पनी विवरण')}</h2>
        <form
          onSubmit={e => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            save.mutate({ ...data, vat_registered: data.vat_registered === 'on' });
          }}
        >
          <div className="form-grid">
            <Field
              label={t('Company name', 'कम्पनी नाम')}
              name="name"
              defaultValue={me.company.name}
              required
              minLength={2}
            />
            <Field label="PAN" name="pan" defaultValue={me.company.pan} pattern="[0-9]{9}" maxLength={9} />
          </div>
          <Field label={t('Address', 'ठेगाना')} name="address" defaultValue={me.company.address} />
          <div className="form-grid">
            <Field
              label={t('Phone', 'फोन')}
              name="phone"
              type="tel"
              maxLength={40}
              defaultValue={me.company.phone || ''}
            />
            <Field
              label={t('Email', 'इमेल')}
              name="email"
              type="email"
              maxLength={254}
              defaultValue={me.company.email || ''}
            />
          </div>
          <div className="field">
            <label htmlFor="invoice-note">{t('Note printed on invoices', 'बीजकमा छापिने टिप्पणी')}</label>
            <textarea
              id="invoice-note"
              name="invoice_note"
              rows={3}
              maxLength={600}
              defaultValue={me.company.invoice_note || ''}
              placeholder={t(
                'e.g. Bank: Nabil Bank, A/C 0123456789. Goods once printed cannot be returned.',
                'जस्तै: बैंक खाता, फिर्ता नीति',
              )}
            />
            <small>
              {t(
                'Bank details, payment terms or a thank-you line. Shown at the bottom of every printed invoice.',
                'बैंक विवरण, भुक्तानी सर्त वा धन्यवाद। हरेक छापिएको बीजकमा देखिन्छ।',
              )}
            </small>
          </div>
          <label className="checkbox-field">
            <input type="checkbox" name="vat_registered" defaultChecked={me.company.vat_registered} />
            {t('Company is VAT registered', 'कम्पनी VAT मा दर्ता छ')}
          </label>
          <p className="muted">
            {t(
              'Setting VAT registration does not enable tax billing. IRD verification is a separate release requirement.',
              'VAT दर्ता छान्दा कर बीजक खुल्दैन। IRD प्रमाणीकरण छुट्टै आवश्यक छ।',
            )}
          </p>
          <ErrorNotice error={save.error} />
          {save.isSuccess && <Success>{t('Company updated.', 'कम्पनी विवरण अद्यावधिक भयो।')}</Success>}
          <Button type="submit" busy={save.isPending}>
            {t('Save company', 'कम्पनी विवरण राख्नुहोस्')}
          </Button>
        </form>
      </section>
      <Units />
      <section className="panel form-panel">
        <h2>{t('Branches & warehouses', 'शाखा र गोदाम')}</h2>
        <div className="warehouse-list">
          {warehouses.data?.map(w => (
            <div key={w.id}>
              <strong>{w.name}</strong>
              <span>{w.branch}</span>
            </div>
          ))}
        </div>
        <form
          onSubmit={e => {
            e.preventDefault();
            warehouse.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <div className="form-grid">
            <Field label={t('Warehouse name', 'गोदाम नाम')} name="name" required minLength={2} />
            <Field label={t('Branch', 'शाखा')} name="branch" required minLength={2} />
          </div>
          <ErrorNotice error={warehouse.error} />
          {warehouse.isSuccess && <Success>{t('Warehouse added.', 'गोदाम थपियो।')}</Success>}
          <Button className="button quiet" type="submit" busy={warehouse.isPending}>
            <Plus size={16} />
            {t('Add warehouse', 'गोदाम थप्नुहोस्')}
          </Button>
        </form>
      </section>
    </>
  );
}
