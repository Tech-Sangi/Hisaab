import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { send } from '../api';
import { useApp } from '../context';
import { Button, ErrorNotice, Field } from '../components';

/* Erase this person's login. App stores require it to be reachable from the website too. The company's
   books stay; the server refuses when the only Owner would leave a team behind with no Owner. */
export function DeleteAccount() {
  const { t } = useApp();
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: (password: string) => send<{ deleted: boolean; company_closed: boolean }>('/me/delete', { password }),
    onSuccess: () => window.location.assign('/'),
  });
  return (
    <section className="panel form-panel danger-panel" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading">{t('Delete my account', 'मेरो खाता मेटाउनुहोस्')}</h2>
      <ul>
        <li>
          {t(
            'Your login, name and email are erased and you are signed out on every device, including the phone app.',
            'तपाईंको लगइन, नाम र इमेल मेटिन्छ र फोन एपसहित सबै उपकरणबाट साइन आउट हुनुहुन्छ।',
          )}
        </li>
        <li>
          {t(
            'Bills and entries you made stay in the company’s books, marked as made by a former user.',
            'तपाईंले बनाएका बिल र प्रविष्टि कम्पनीको खातामा रहन्छन्, पूर्व प्रयोगकर्ताले बनाएको भनी।',
          )}
        </li>
        <li>
          {t(
            'If you are the only person in the company, nobody can open it afterwards.',
            'कम्पनीमा तपाईं मात्र हुनुहुन्छ भने पछि कसैले खोल्न सक्दैन।',
          )}
        </li>
        <li>
          {t(
            'If you are the only Owner and others work here, make someone else Owner first.',
            'तपाईं मात्र मालिक हुनुहुन्छ र अरू पनि हुनुहुन्छ भने पहिले अर्कोलाई मालिक बनाउनुहोस्।',
          )}
        </li>
      </ul>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!confirm) return;
          remove.mutate(String(new FormData(e.currentTarget).get('password')));
        }}
      >
        <Field
          label={t('Your password', 'तपाईंको पासवर्ड')}
          name="password"
          type="password"
          required
          autoComplete="current-password"
        />
        <label className="check-row">
          <input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} />
          <span>{t('I understand this can’t be undone.', 'यो फर्काउन सकिँदैन भन्ने बुझेँ।')}</span>
        </label>
        <ErrorNotice error={remove.error} />
        <Button type="submit" className="button danger" busy={remove.isPending} disabled={!confirm}>
          {t('Delete my account', 'मेरो खाता मेटाउनुहोस्')}
        </Button>
      </form>
    </section>
  );
}
