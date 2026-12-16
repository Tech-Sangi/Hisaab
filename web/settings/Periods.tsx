import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import { send } from '../api';
import { useApp } from '../context';
import { Button, ErrorNotice, Field, Success } from '../components';

export function Periods() {
  const { me, t } = useApp();
  const cache = useQueryClient();
  const [through, setThrough] = useState(me.company.locked_through || '');
  const [confirmed, setConfirmed] = useState(false);
  const lock = useMutation({
    mutationFn: () => send('/periods/lock', { through }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['me'] }),
  });
  return (
    <section className="panel form-panel">
      <h2>{t('Close an accounting period', 'लेखा अवधि बन्द')}</h2>
      <p>
        {t(
          'Locking prevents new postings on or before the selected date. Locks only move forward. Reconcile your books and export reports before closing.',
          'तोकिएको मितिसम्म नयाँ कारोबार प्रविष्ट हुँदैन। बन्द मिति अगाडि मात्र बढ्छ। बन्द गर्नुअघि लेखा मिलाएर प्रतिवेदन निकाल्नुहोस्।',
        )}
      </p>
      <p>
        {t('Currently locked through', 'हाल बन्द मिति')}:{' '}
        <strong>{me.company.locked_through || t('No closed periods', 'अवधि बन्द छैन')}</strong>
      </p>
      <Field
        label={t('Lock through (AD)', 'यो मितिसम्म बन्द (AD)')}
        type="date"
        max={me.today}
        min={me.company.locked_through || undefined}
        value={through}
        onChange={e => {
          setThrough(e.target.value);
          setConfirmed(false);
        }}
      />
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        {t(
          'I reviewed the reports and understand this lock cannot be reversed in the app.',
          'प्रतिवेदन जाँचेँ र यो बन्द मिति एपबाट उल्टाउन सकिँदैन भन्ने बुझेँ।',
        )}
      </label>
      <ErrorNotice error={lock.error} />
      {lock.isSuccess && <Success>{t('Period locked.', 'अवधि बन्द भयो।')}</Success>}
      <Button disabled={!confirmed || !through} busy={lock.isPending} onClick={() => lock.mutate()}>
        <LockKeyhole size={16} />
        {t('Lock period', 'अवधि बन्द गर्नुहोस्')}
      </Button>
    </section>
  );
}
