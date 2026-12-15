import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { send } from '../api';
import { useApp } from '../context';
import { Button, ErrorNotice, Field, Success } from '../components';

export function MyAccount() {
  const { t, me, themeChoice, setTheme, language, setLanguage } = useApp();
  const change = useMutation({
    mutationFn: (data: { current_password: string; new_password: string }) => send('/me/password', data),
  });
  const [mismatch, setMismatch] = useState(false);
  return (
    <section className="panel form-panel">
      <h2>{t('My account', 'मेरो खाता')}</h2>
      <p>
        {me.name} · {me.email} · {me.role}
      </p>
      <h3 id="appearance-label">{t('Appearance', 'देखावट')}</h3>
      <p>
        {t(
          'Match device follows the light or dark setting of this phone or computer.',
          'उपकरण अनुसार रोज्दा यो फोन वा कम्प्युटरको सेटिङ पछ्याउँछ।',
        )}
      </p>
      <div className="segmented" role="group" aria-labelledby="appearance-label">
        {(
          [
            ['light', 'Light', 'उज्यालो'],
            ['dark', 'Dark', 'अँध्यारो'],
            ['system', 'Match device', 'उपकरण अनुसार'],
          ] as const
        ).map(([value, en, ne]) => (
          <button key={value} type="button" aria-pressed={themeChoice === value} onClick={() => setTheme(value)}>
            {t(en, ne)}
          </button>
        ))}
      </div>
      <h3 id="language-label">{t('Language', 'भाषा')}</h3>
      <div className="segmented" role="group" aria-labelledby="language-label">
        {(
          [
            ['en', 'English'],
            ['ne', 'नेपाली'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            lang={value}
            aria-pressed={language === value}
            onClick={() => setLanguage(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <h3>{t('Change your password', 'पासवर्ड परिवर्तन')}</h3>
      <form
        onSubmit={e => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const next = String(data.get('new_password'));
          if (next !== String(data.get('confirm_password'))) {
            setMismatch(true);
            return;
          }
          setMismatch(false);
          change.mutate(
            { current_password: String(data.get('current_password')), new_password: next },
            { onSuccess: () => form.reset() },
          );
        }}
      >
        <Field
          label={t('Current password', 'हालको पासवर्ड')}
          name="current_password"
          type="password"
          required
          autoComplete="current-password"
        />
        <div className="form-grid">
          <Field
            label={t('New password', 'नयाँ पासवर्ड')}
            name="new_password"
            type="password"
            minLength={12}
            required
            autoComplete="new-password"
            hint={t('Use at least 12 characters.', 'कम्तीमा १२ अक्षर।')}
          />
          <Field
            label={t('Repeat new password', 'नयाँ पासवर्ड दोहोर्याउनुहोस्')}
            name="confirm_password"
            type="password"
            minLength={12}
            required
            autoComplete="new-password"
          />
        </div>
        {mismatch && <ErrorNotice error={t('The new passwords do not match.', 'नयाँ पासवर्ड मिलेनन्।')} />}
        <ErrorNotice error={change.error} />
        {change.isSuccess && (
          <Success>
            {t(
              'Password changed. Your other devices were signed out.',
              'पासवर्ड परिवर्तन भयो। अन्य उपकरणबाट साइन आउट गरियो।',
            )}
          </Success>
        )}
        <Button type="submit" busy={change.isPending}>
          {t('Change password', 'पासवर्ड परिवर्तन गर्नुहोस्')}
        </Button>
      </form>
    </section>
  );
}
