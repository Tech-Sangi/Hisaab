import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { send } from '../api';
import { useApp, refreshCompany } from '../context';
import { Button, ErrorNotice, Select, Success } from '../components';

type Preview = {
  id: string;
  warehouse?: string | null;
  valid: boolean;
  rows: Record<string, unknown>[];
  row_count: number;
  errors: { row: number; message: string }[];
};

export function ImportManager() {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const [kind, setKind] = useState('products');
  const [csv, setCSV] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [token, setToken] = useState(crypto.randomUUID());
  // Opening balances open one warehouse's books: the one being viewed, or one chosen here when viewing all of several.
  const { warehouse: viewed } = useApp();
  const [chosen, setChosen] = useState('');
  const [tried, setTried] = useState(false);
  const askWarehouse = kind === 'opening_balances' && me.warehouses.length > 1;
  const target = viewed || chosen;
  const check = useMutation({
    mutationFn: () =>
      send<Preview>('/imports/preview', { kind, csv, ...(askWarehouse ? { warehouse_id: target } : {}) }),
    onSuccess: data => {
      setPreview(data);
      setToken(crypto.randomUUID());
    },
  });
  const commit = useMutation({
    mutationFn: () => send(`/imports/${preview?.id}/commit`, undefined, { 'Idempotency-Key': token }),
    onSuccess: () => {
      refreshCompany(cache, me.tenant_id);
      setPreview(null);
      setCSV('');
    },
  });
  return (
    <section className="panel form-panel">
      <h2>{t('Import business records', 'व्यवसायका अभिलेख आयात')}</h2>
      <p>
        {t(
          'Download a template, fill it in, then preview before importing. Imports are atomic; errors leave your books unchanged.',
          'ढाँचा डाउनलोड गरी विवरण भर्नुहोस् र आयातअघि समीक्षा गर्नुहोस्। त्रुटि हुँदा लेखा परिवर्तन हुँदैन।',
        )}
      </p>
      <div className="form-grid">
        <Select
          label={t('Import type', 'आयात प्रकार')}
          value={kind}
          onChange={e => {
            setKind(e.target.value);
            setPreview(null);
            setCSV('');
            commit.reset();
          }}
        >
          {[
            ['products', 'Products', 'वस्तुहरू'],
            ['contacts', 'Contacts', 'सम्पर्क'],
            ['opening_stock', 'Opening stock', 'सुरु मौज्दात'],
            ['opening_balances', 'Opening balances', 'सुरु खाताको मौज्दात'],
          ].map(([k, en, ne]) => (
            <option key={k} value={k}>
              {t(en, ne)}
            </option>
          ))}
        </Select>
        {askWarehouse && (
          <Select
            label={t('Warehouse', 'गोदाम')}
            value={target}
            disabled={!!viewed}
            error={
              tried && !target
                ? t('Choose the warehouse this money belongs to', 'यो रकम कुन गोदामको हो छान्नुहोस्')
                : undefined
            }
            hint={viewed ? t('The warehouse you are viewing.', 'तपाईंले हेरिरहेको गोदाम।') : undefined}
            onChange={e => {
              setChosen(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">{t('Choose a warehouse', 'गोदाम छान्नुहोस्')}</option>
            {me.warehouses.map(w => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        )}
        <label className="field">
          <span>{t('CSV file', 'CSV फाइल')}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (file) {
                setCSV(await file.text());
                setPreview(null);
              }
            }}
          />
        </label>
      </div>
      <a className="text-link" href={`/api/v1/imports/templates/${kind}`}>
        <Download size={15} />
        {t('Download template', 'ढाँचा डाउनलोड')}
      </a>
      <label className="field">
        <span>{t('CSV contents', 'CSV विवरण')}</span>
        <textarea
          rows={7}
          value={csv}
          onChange={e => {
            setCSV(e.target.value);
            setPreview(null);
          }}
          spellCheck={false}
        />
      </label>
      <ErrorNotice error={check.error || commit.error} />
      {commit.isSuccess && <Success>{t('Records imported successfully.', 'अभिलेख आयात भयो।')}</Success>}
      <Button
        className="button quiet"
        disabled={!csv}
        busy={check.isPending}
        onClick={() => {
          if (askWarehouse && !target) {
            setTried(true);
            return;
          }
          check.mutate();
        }}
      >
        <Upload size={16} />
        {t('Preview import', 'आयात समीक्षा')}
      </Button>
      {preview && (
        <div className="import-preview">
          <h3>
            {preview.row_count} {t('validated rows', 'जाँच गरिएका लाइन')}
          </h3>
          {preview.warehouse && me.warehouses.length > 1 && (
            <p>
              {t(`These opening balances go into ${preview.warehouse}.`, `यी सुरु मौज्दात ${preview.warehouse} मा जान्छन्।`)}
            </p>
          )}
          {preview.errors.length > 0 && (
            <div className="notice error">
              <ul>
                {preview.errors.map((x, i) => (
                  <li key={i}>
                    {t('Row', 'लाइन')} {x.row}: {x.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.rows.length > 0 && (
            <div className="table-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {Object.keys(preview.rows[0]).map(key => (
                      <th key={key}>{key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 10).map((row, i) => (
                    <tr key={i}>
                      {Object.values(row).map((v, j) => (
                        <td key={j}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted">
            {t(
              'Preview shows up to 10 rows. The server validates the entire file, with a 5,000-row limit.',
              'समीक्षामा १० लाइनसम्म देखिन्छ। सर्भरले ५,००० लाइनसम्म पूरा फाइल जाँच्छ।',
            )}
          </p>
          <Button busy={commit.isPending} disabled={!preview.valid || commit.isSuccess} onClick={() => commit.mutate()}>
            {t('Confirm import', 'आयात पुष्टि')}
          </Button>
        </div>
      )}
    </section>
  );
}
