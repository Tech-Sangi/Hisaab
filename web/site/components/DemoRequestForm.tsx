/*
 * "Book a demo" form on the contact page. It posts to /api/v1/demo-requests, which emails Tech Sangi;
 * nothing is stored. Validation runs on blur and on submit, every field keeps what was typed when the
 * request fails, and the plan can be preselected with ?plan=Basic or ?plan=Pro from the pricing cards.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { send, ApiError } from '../../api';
import { humanCheckHeaders, prepareHumanCheck } from '../../humancheck';
import { COMPANY } from '../content';

type Values = {
  name: string;
  business: string;
  email: string;
  phone: string;
  sells: string;
  people: '' | '1' | '2-5' | '6-15' | '16+';
  plan: '' | 'Basic' | 'Pro' | 'Not sure';
  message: string;
};
type Errors = Partial<Record<'name' | 'business' | 'contact' | 'email' | 'phone', string>>;

const EMPTY: Values = { name: '', business: '', email: '', phone: '', sells: '', people: '', plan: '', message: '' };
const PEOPLE: [Values['people'], string][] = [
  ['1', 'Just me'],
  ['2-5', '2 to 5'],
  ['6-15', '6 to 15'],
  ['16+', '16 or more'],
];
const PLANS: Values['plan'][] = ['Basic', 'Pro', 'Not sure'];

function check(v: Values): Errors {
  const e: Errors = {};
  if (v.name.trim().length < 2) e.name = 'Enter your name.';
  if (v.business.trim().length < 2) e.business = 'Enter the name of your business.';
  if (!v.email.trim() && !v.phone.trim()) e.contact = 'Give an email address or a phone number so we can reach you.';
  if (v.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim()))
    e.email = 'Enter an email address like name@business.com.np.';
  if (v.phone.trim() && !/^[0-9+\-() ]{7,30}$/.test(v.phone.trim()))
    e.phone = 'Enter a phone number using digits, like 98XXXXXXXX.';
  return e;
}

function Text({
  label,
  hint,
  error,
  multiline,
  ...props
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  multiline?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement> &
  React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const shared = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note };
  return (
    <div className={`cf-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea {...shared} {...(props as React.TextareaHTMLAttributes<HTMLTextAreaElement>)} />
      ) : (
        <input {...shared} {...(props as React.InputHTMLAttributes<HTMLInputElement>)} />
      )}
      {error ? (
        <small id={note} className="cf-error">
          {error}
        </small>
      ) : (
        hint && <small id={note}>{hint}</small>
      )}
    </div>
  );
}

function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="cf-choices">
      <legend>{legend}</legend>
      <div>
        {options.map(([v, label]) => (
          <label key={v} className={value === v ? 'is-on' : ''}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DemoRequestForm() {
  const { search } = useLocation();
  const [values, setValues] = useState<Values>(() => {
    const plan = new URLSearchParams(search).get('plan');
    return { ...EMPTY, plan: plan === 'Basic' || plan === 'Pro' ? plan : '' };
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [sent, setSent] = useState<Values | null>(null);
  const [attempt, setAttempt] = useState(0);
  const trap = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    prepareHumanCheck().catch(() => undefined); // solve the bot check while the person types
  }, []);
  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);
  useEffect(() => {
    if (attempt) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const all = check(values);
  const shown = (k: keyof Errors, ...fields: string[]) =>
    submitted || fields.some(f => touched[f]) ? all[k] : undefined;
  const set =
    <K extends keyof Values>(k: K) =>
    (e: { target: { value: string } }) =>
      setValues(v => ({ ...v, [k]: e.target.value }));
  const blur = (k: string) => () => setTouched(t => ({ ...t, [k]: true }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setFailure('');
    if (Object.keys(all).length) {
      setAttempt(n => n + 1); // focus moves to the first field to fix once its error has rendered
      return;
    }
    if (trap.current?.value) {
      setSent(values); // a form-filling bot: pretend it worked, send nothing
      return;
    }
    setBusy(true);
    const body = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
    try {
      try {
        await send('/demo-requests', body, await humanCheckHeaders());
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 428)) throw error;
        await send('/demo-requests', body, await humanCheckHeaders()); // the bot-check proof expired: one retry
      }
      setSent(values);
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.status === 429
          ? 'Too many requests from this connection. Try again in 15 minutes.'
          : error instanceof ApiError && error.status < 500
            ? error.message
            : `The request didn't go through. Check your connection and send it again.`,
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <div className="cf-sent" role="status">
        <h3 ref={done} tabIndex={-1}>
          Request sent
        </h3>
        <p>
          Thanks, {sent.name.split(' ')[0]}. Tech Sangi will contact you at {sent.email || sent.phone} to arrange a demo
          for {sent.business}.
        </p>
        <button
          type="button"
          className="site-button"
          onClick={() => {
            setSent(null);
            setValues({ ...EMPTY });
            setTouched({});
            setSubmitted(false);
          }}
        >
          Send another request
        </button>
      </div>
    );

  return (
    <form ref={formRef} className="cf" onSubmit={submit} noValidate>
      <div className="cf-row">
        <Text
          label="Your name"
          name="name"
          autoComplete="name"
          required
          value={values.name}
          onChange={set('name')}
          onBlur={blur('name')}
          error={shown('name', 'name')}
        />
        <Text
          label="Business name"
          name="business"
          autoComplete="organization"
          required
          value={values.business}
          onChange={set('business')}
          onBlur={blur('business')}
          error={shown('business', 'business')}
        />
      </div>
      <div className="cf-row">
        <Text
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          value={values.email}
          onChange={set('email')}
          onBlur={blur('email')}
          error={shown('email', 'email') ?? shown('contact', 'email', 'phone')}
          hint="Email or phone, whichever you prefer."
        />
        <Text
          label="Phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={values.phone}
          onChange={set('phone')}
          onBlur={blur('phone')}
          error={shown('phone', 'phone')}
          hint="A mobile number is fine."
        />
      </div>
      <Text
        label="What does your business sell?"
        name="sells"
        value={values.sells}
        onChange={set('sells')}
        hint="For example groceries, hardware, printing or wholesale rice."
      />
      <Choices
        legend="How many people will use Hisaab?"
        name="people"
        options={PEOPLE}
        value={values.people}
        onChange={people => setValues(v => ({ ...v, people }))}
      />
      <Choices
        legend="Which plan interests you?"
        name="plan"
        options={PLANS.map(p => [p, p] as [Values['plan'], string])}
        value={values.plan}
        onChange={plan => setValues(v => ({ ...v, plan }))}
      />
      <Text
        label="Anything we should know?"
        name="message"
        multiline
        rows={4}
        maxLength={2000}
        value={values.message}
        onChange={set('message')}
        hint="How you keep your books today, how many bills a day, or a good time to call."
      />
      {/* Honeypot: hidden from people and screen readers; only form-filling bots fill it in. */}
      <div className="cf-trap" aria-hidden="true">
        <label>
          Company website
          <input ref={trap} name="company_url" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {failure && (
        <p className="cf-failure" role="alert">
          {failure} You can also reach Tech Sangi at <a href={COMPANY.url}>techsangi.com.np</a>.
        </p>
      )}
      <div className="cf-actions">
        <button type="submit" className="site-button primary" disabled={busy} aria-busy={busy}>
          {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
          {busy ? 'Sending request' : 'Request a demo'}
        </button>
        <small>Your details go only to Tech Sangi, to arrange the demo.</small>
      </div>
    </form>
  );
}
