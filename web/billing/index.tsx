/* Plans and paying for them: the Plan tab in Settings, the checkout (pay by QR, then send the
   screenshot) and the "being checked" status. Nothing here switches a plan on; a person at Tech Sangi
   checks each payment, and the server is the only judge of what a plan allows. */
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, ImageUp, ShieldCheck } from 'lucide-react';
import { api, ApiError, send } from '../api';
import { DateText, useApp, useData } from '../context';
import { Button, ErrorNotice, Field, PageHeading, QueryState } from '../components';
import './billing.css';

export type PaymentRequest = {
  id: string;
  reference: string;
  plan: 'basic' | 'pro';
  plan_name: string;
  period: 'month' | 'year';
  amount_npr: number;
  status: 'awaiting_proof' | 'submitted' | 'approved' | 'rejected' | 'cancelled';
  payer_name: string;
  payer_phone: string;
  has_proof: boolean;
  created_at: string;
  marked_paid_at: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  reject_reason: string;
  period_start: string | null;
  period_end: string | null;
};
type Overview = {
  plan: {
    plan: string;
    plan_name: string;
    status: string;
    ends_at: string | null;
    ends_on: string | null;
    limits: { members: number | null; warehouses: number | null; features: string[] };
    suspended_reason: string;
  };
  usage: { members: number; warehouses: number };
  can_pay: boolean;
  open_request: PaymentRequest | null;
  history: PaymentRequest[];
};
type Checkout = {
  merchant_name: string;
  qr_image: string;
  plans: { id: 'basic' | 'pro'; name: string; includes: string[]; prices: { month: number; year: number } }[];
  support_phone: string;
  support_email: string;
  support_whatsapp: string;
  hours: string;
  review_time: string;
  ready: boolean;
};

export const rupees = (n: number) => 'NPR ' + n.toLocaleString('en-IN');
const periodName = (period: string, t: (en: string, ne: string) => string) =>
  period === 'year' ? t('1 year', '1 वर्ष') : t('1 month', '1 महिना');

export function StatusLabel({ status }: { status: string }) {
  const { t } = useApp();
  const labels: Record<string, [string, string]> = {
    trial: ['Free trial', 'निःशुल्क परीक्षण'],
    active: ['Active', 'चालु'],
    complimentary: ['No end date', 'अन्तिम मिति छैन'],
    expired: ['Ended: view only', 'सकियो: हेर्न मात्र'],
    suspended: ['Paused', 'रोकिएको'],
    awaiting_proof: ['Screenshot not sent', 'स्क्रिनसट पठाइएको छैन'],
    submitted: ['Being checked', 'जाँच हुँदै'],
    approved: ['Approved', 'स्वीकृत'],
    rejected: ['Not confirmed', 'पुष्टि भएन'],
    cancelled: ['Cancelled', 'रद्द'],
  };
  const [en, ne] = labels[status] || [status, status];
  return <span className={`plan-status plan-status-${status}`}>{t(en, ne)}</span>;
}

/* ---- Settings, Plan ------------------------------------------------------------------------------------ */

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const { t } = useApp();
  return (
    <div className="plan-meter">
      <span>{label}</span>
      <strong>
        {used}
        {limit === null ? '' : ` / ${limit}`}
      </strong>
      {limit === null ? (
        <small>{t('No limit', 'सीमा छैन')}</small>
      ) : (
        <meter min={0} max={limit} value={Math.min(used, limit)} aria-label={label} />
      )}
    </div>
  );
}

export function PlanPanel() {
  const { t } = useApp();
  const overview = useData<Overview>('/billing');
  const checkout = useData<Checkout>('/billing/checkout');
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const periodLabel = useId();
  return (
    <QueryState query={overview}>
      {data => (
        <>
          <section className="panel form-panel plan-current" aria-labelledby="plan-current-title">
            <h2 id="plan-current-title">
              {t('Your plan', 'तपाईंको योजना')}: {data.plan.plan_name}{' '}
              {data.plan.status !== 'trial' && <StatusLabel status={data.plan.status} />}
            </h2>
            <p>
              {data.plan.status === 'complimentary'
                ? t('Hisaab is free for your company, with no end date.', 'तपाईंको कम्पनीका लागि Hisaab निःशुल्क छ।')
                : data.plan.status === 'suspended'
                  ? t(
                      `Tech Sangi paused this account: ${data.plan.suspended_reason}. Your records are safe and can be viewed and exported.`,
                      `Tech Sangi ले यो खाता रोकेको छ: ${data.plan.suspended_reason}। अभिलेख सुरक्षित छन्, हेर्न र निकाल्न मिल्छ।`,
                    )
                  : data.plan.status === 'expired'
                    ? t(
                        `It ended on ${data.plan.ends_on}. Everything is still here to view and export. Pay for a plan to make changes again.`,
                        `यो ${data.plan.ends_on} मा सकियो। सबै अभिलेख हेर्न र निकाल्न मिल्छ। फेरि परिवर्तन गर्न योजना तिर्नुहोस्।`,
                      )
                    : t(
                        `It runs until ${data.plan.ends_on}, Nepal time. It doesn't renew by itself.`,
                        `यो नेपाल समय अनुसार ${data.plan.ends_on} सम्म चल्छ। आफैं नवीकरण हुँदैन।`,
                      )}
            </p>
            <div className="plan-meters">
              <Meter
                label={t('Team members', 'टोली सदस्य')}
                used={data.usage.members}
                limit={data.plan.limits.members}
              />
              <Meter
                label={t('Warehouses', 'गोदाम')}
                used={data.usage.warehouses}
                limit={data.plan.limits.warehouses}
              />
            </div>
            {data.open_request && (
              <div className="notice info" role="status">
                <p>
                  {data.open_request.status === 'submitted'
                    ? t(
                        `Your ${data.open_request.plan_name} payment (${data.open_request.reference}) is being checked.`,
                        `तपाईंको ${data.open_request.plan_name} भुक्तानी (${data.open_request.reference}) जाँच हुँदैछ।`,
                      )
                    : t(
                        `You started paying for ${data.open_request.plan_name} (${data.open_request.reference}) but haven't sent the screenshot.`,
                        `तपाईंले ${data.open_request.plan_name} (${data.open_request.reference}) तिर्न सुरु गर्नुभयो तर स्क्रिनसट पठाउनुभएको छैन।`,
                      )}
                </p>
                <Link
                  className="button quiet"
                  to={`/billing/checkout?plan=${data.open_request.plan}&period=${data.open_request.period}`}
                >
                  {data.open_request.status === 'submitted'
                    ? t('See its status', 'स्थिति हेर्नुहोस्')
                    : t('Finish paying', 'भुक्तानी पूरा गर्नुहोस्')}
                </Link>
              </div>
            )}
          </section>
          {data.can_pay && !data.open_request && (
            <QueryState query={checkout}>
              {details => (
                <section className="panel form-panel" aria-labelledby="plan-choose-title">
                  <div className="plan-choose-heading">
                    <h2 id="plan-choose-title">{t('Choose a plan', 'योजना रोज्नुहोस्')}</h2>
                    <div className="segmented" role="group" aria-labelledby={periodLabel}>
                      <span id={periodLabel} className="sr-only">
                        {t('Pay for', 'अवधि')}
                      </span>
                      {(['month', 'year'] as const).map(value => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={period === value}
                          onClick={() => setPeriod(value)}
                        >
                          {value === 'month'
                            ? t('Monthly', 'मासिक')
                            : t('Yearly, 2 months free', 'वार्षिक, 2 महिना निःशुल्क')}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="plan-options">
                    {details.plans.map(plan => (
                      <article key={plan.id} className="plan-option" aria-labelledby={`plan-${plan.id}`}>
                        <h3 id={`plan-${plan.id}`}>{plan.name}</h3>
                        <p className="plan-option-price">
                          <strong>{rupees(plan.prices[period])}</strong>{' '}
                          {period === 'year' ? t('a year', 'प्रति वर्ष') : t('a month', 'प्रति महिना')}
                        </p>
                        <ul>
                          {plan.includes.map(item => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                        <Link
                          className={data.plan.plan === plan.id ? 'button' : 'button quiet'}
                          to={`/billing/checkout?plan=${plan.id}&period=${period}`}
                        >
                          {data.plan.plan === plan.id
                            ? t(`Renew ${plan.name}`, `${plan.name} नवीकरण गर्नुहोस्`)
                            : t(`Pay for ${plan.name}`, `${plan.name} तिर्नुहोस्`)}
                        </Link>
                      </article>
                    ))}
                  </div>
                  <p className="plan-footnote">
                    {t(
                      'You pay by QR from any banking app or wallet. A person at Tech Sangi checks each payment before the plan starts.',
                      'जुनसुकै बैंक एप वा वालेटबाट QR मार्फत तिर्नुहोस्। योजना सुरु हुनुअघि Tech Sangi का एक जनाले हरेक भुक्तानी जाँच्छन्।',
                    )}
                  </p>
                </section>
              )}
            </QueryState>
          )}
          {data.history.length > 0 && (
            <section className="panel" aria-labelledby="plan-history-title">
              <h2 id="plan-history-title">{t('Payments', 'भुक्तानीहरू')}</h2>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('Reference', 'सन्दर्भ')}</th>
                      <th scope="col">{t('Plan', 'योजना')}</th>
                      <th scope="col" className="numeric">
                        {t('Amount', 'रकम')}
                      </th>
                      <th scope="col">{t('Started', 'सुरु')}</th>
                      <th scope="col">{t('Status', 'स्थिति')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map(row => (
                      <tr key={row.id}>
                        <td className="plan-ref">{row.reference}</td>
                        <td>
                          {row.plan_name}, {periodName(row.period, t)}
                        </td>
                        <td className="numeric">{rupees(row.amount_npr)}</td>
                        <td>
                          <DateText value={row.created_at.slice(0, 10)} />
                        </td>
                        <td>
                          <StatusLabel status={row.status} />
                          {row.reject_reason && <small className="plan-reason">{row.reject_reason}</small>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </QueryState>
  );
}

/* ---- Checkout ------------------------------------------------------------------------------------------ */

/* Phone screenshots can be 3–5 MB PNGs. Shrink to at most 1600 px as a JPEG before sending: it stays under the
   server's 2 MB limit and uploads quickly on mobile data. The server re-encodes it again either way. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('That picture could not be read'))),
      'image/jpeg',
      0.86,
    ),
  );
}

function keyFor(plan: string, period: string) {
  const name = `hisaab-pay-${plan}-${period}`;
  let key = sessionStorage.getItem(name);
  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem(name, key);
  }
  return key;
}

function BillSlip({
  plan,
  period,
  request,
}: {
  plan: Checkout['plans'][number];
  period: 'month' | 'year';
  request?: PaymentRequest;
}) {
  const { t } = useApp();
  const amount = request?.amount_npr ?? plan.prices[period];
  return (
    <aside className="bill-slip" aria-labelledby="bill-slip-title">
      <h2 id="bill-slip-title">{t('Your order', 'तपाईंको अर्डर')}</h2>
      <p className="bill-slip-line">
        <span>
          Hisaab {plan.name}, {periodName(period, t)}
        </span>
        <span>{rupees(amount)}</span>
      </p>
      <ul className="bill-slip-includes">
        {plan.includes.map(item => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="bill-slip-total">
        <span>{t('Total', 'जम्मा')}</span>
        <strong>{rupees(amount)}</strong>
      </p>
      <p className="bill-slip-note">{t('No tax or fee is added.', 'कुनै कर वा शुल्क थपिँदैन।')}</p>
      {request && (
        <p className="bill-slip-ref">
          <span>{t('Payment reference', 'भुक्तानी सन्दर्भ')}</span>
          <strong className="ref-stamp">{request.reference}</strong>
        </p>
      )}
      <ul className="bill-slip-terms">
        <li>{t('Doesn’t renew by itself. Access ends with the period.', 'आफैं नवीकरण हुँदैन। अवधिसँगै पहुँच सकिन्छ।')}</li>
        <li>
          {t(
            'A person at Tech Sangi checks the payment before the plan starts.',
            'योजना सुरु हुनुअघि Tech Sangi का एक जनाले भुक्तानी जाँच्छन्।',
          )}
        </li>
      </ul>
    </aside>
  );
}

export function CheckoutPage() {
  const { t, me } = useApp();
  const [params] = useSearchParams();
  const plan = params.get('plan') === 'basic' ? 'basic' : 'pro';
  const period = params.get('period') === 'year' ? 'year' : 'month';
  const details = useData<Checkout>('/billing/checkout');
  const cache = useQueryClient();
  const [request, setRequest] = useState<PaymentRequest>();
  const [step, setStep] = useState<1 | 2>(1);
  const [retry, setRetry] = useState(0);
  const started = useRef('');
  const begin = useMutation({
    mutationFn: () =>
      send<PaymentRequest>('/billing/requests', { plan, period }, { 'Idempotency-Key': keyFor(plan, period) }),
    onSuccess: row => {
      if (!['awaiting_proof', 'submitted'].includes(row.status)) {
        // This tab's key belongs to a payment that is already finished: start a fresh one.
        sessionStorage.removeItem(`hisaab-pay-${plan}-${period}`);
        started.current = '';
        setRetry(n => n + 1);
        return;
      }
      setRequest(row);
      if (row.marked_paid_at && row.status === 'awaiting_proof') setStep(2);
    },
  });
  useEffect(() => {
    if (me.role !== 'Owner' || started.current === plan + period || retry > 2) return;
    started.current = plan + period;
    begin.mutate();
  }, [plan, period, me.role, begin, retry]);
  const cancel = useMutation({
    mutationFn: (id: string) => send<PaymentRequest>(`/billing/requests/${id}/cancel`),
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: [me.tenant_id, '/billing'] });
      started.current = '';
      begin.reset();
      begin.mutate();
    },
  });
  if (me.role !== 'Owner')
    return (
      <div className="empty">
        <h1>{t('Only an Owner can pay for the plan', 'योजना Owner ले मात्र तिर्न सक्नुहुन्छ')}</h1>
        <Link to="/settings?tab=plan">{t('See the plan', 'योजना हेर्नुहोस्')}</Link>
      </div>
    );
  const conflict = begin.error instanceof ApiError && begin.error.status === 409;
  return (
    <>
      <PageHeading
        title={t('Pay for Hisaab', 'Hisaab को शुल्क तिर्नुहोस्')}
        description={t('Pay by QR, then send us the screenshot.', 'QR बाट तिर्नुहोस्, अनि स्क्रिनसट पठाउनुहोस्।')}
        action={
          <Link className="button quiet" to="/settings?tab=plan">
            <ArrowLeft size={16} />
            {t('Back to plan', 'योजनामा फर्कनुहोस्')}
          </Link>
        }
      />
      <QueryState query={details}>
        {info => {
          const chosen = info.plans.find(p => p.id === plan)!;
          if (!info.ready)
            return (
              <ErrorNotice
                error={t(
                  'Payments are not set up on this server yet. Contact Tech Sangi.',
                  'यस सर्भरमा भुक्तानी अझै मिलाइएको छैन। Tech Sangi लाई सम्पर्क गर्नुहोस्।',
                )}
              />
            );
          if (request?.status === 'submitted') return <SentForChecking request={request} info={info} />;
          return (
            <div className="checkout">
              <BillSlip plan={chosen} period={period} request={request} />
              <section className="checkout-steps panel" aria-labelledby="checkout-step-title">
                <ol className="checkout-progress" aria-label={t('Steps', 'चरणहरू')}>
                  <li aria-current={step === 1 ? 'step' : undefined} className={step > 1 ? 'done' : ''}>
                    {t('Pay with QR', 'QR बाट तिर्नुहोस्')}
                  </li>
                  <li aria-current={step === 2 ? 'step' : undefined}>{t('Send the screenshot', 'स्क्रिनसट पठाउनुहोस्')}</li>
                </ol>
                {conflict ? (
                  <ConflictNotice
                    message={begin.error?.message ?? ''}
                    onCancel={id => cancel.mutate(id)}
                    busy={cancel.isPending}
                  />
                ) : (
                  <ErrorNotice error={begin.error || cancel.error} />
                )}
                {/* While another plan's payment is open there is no amount or reference for this one yet, so the QR
                    stays hidden: nobody should pay without them. */}
                {conflict ? null : step === 1 ? (
                  <PayStep
                    info={info}
                    request={request}
                    busy={begin.isPending}
                    onPaid={setRequest}
                    next={() => setStep(2)}
                  />
                ) : (
                  request && <ProofStep request={request} back={() => setStep(1)} onSent={setRequest} />
                )}
              </section>
            </div>
          );
        }}
      </QueryState>
    </>
  );
}

function ConflictNotice({
  message,
  onCancel,
  busy,
}: {
  message: string;
  onCancel: (id: string) => void;
  busy: boolean;
}) {
  const { t } = useApp();
  const overview = useData<Overview>('/billing');
  const open = overview.data?.open_request;
  return (
    <div className="notice warning" role="alert">
      <p>{message}</p>
      {open && open.status === 'awaiting_proof' && (
        <div className="notice-actions">
          <Link className="button quiet" to={`/billing/checkout?plan=${open.plan}&period=${open.period}`}>
            {t(`Go back to ${open.plan_name}`, `${open.plan_name} मा फर्कनुहोस्`)}
          </Link>
          <Button type="button" className="button quiet" busy={busy} onClick={() => onCancel(open.id)}>
            {t('I haven’t paid: cancel it', 'मैले तिरेको छैन: रद्द गर्नुहोस्')}
          </Button>
        </div>
      )}
    </div>
  );
}

function PayStep({
  info,
  request,
  busy,
  onPaid,
  next,
}: {
  info: Checkout;
  request?: PaymentRequest;
  busy: boolean;
  onPaid: (row: PaymentRequest) => void;
  next: () => void;
}) {
  const { t } = useApp();
  const paid = useMutation({
    mutationFn: () => send<PaymentRequest>(`/billing/requests/${request!.id}/paid`),
    onSuccess: row => {
      onPaid(row);
      next();
    },
  });
  return (
    <div className="pay-step">
      <h2 id="checkout-step-title" className="sr-only">
        {t('Pay with QR', 'QR बाट तिर्नुहोस्')}
      </h2>
      <p className="pay-amount">
        <span>{t('Amount to pay', 'तिर्ने रकम')}</span>
        <strong>{request ? rupees(request.amount_npr) : '…'}</strong>
      </p>
      <figure className="pay-qr">
        <img
          src={info.qr_image}
          width={737}
          height={1280}
          alt={t(`Fonepay QR code for ${info.merchant_name}`, `${info.merchant_name} को Fonepay QR कोड`)}
        />
        <figcaption>
          <ShieldCheck size={16} aria-hidden="true" />
          {t(
            `Your banking app should show ${info.merchant_name} before you confirm.`,
            `पुष्टि गर्नुअघि तपाईंको बैंक एपमा ${info.merchant_name} देखिनुपर्छ।`,
          )}
        </figcaption>
      </figure>
      {/* On a wide panel these sit beside the QR; on a phone they follow it (billing.css). */}
      <div className="pay-details">
        <ol className="pay-howto">
          <li>
            {t(
              'Scan the code with eSewa, Khalti, IME Pay or any banking app.',
              'eSewa, Khalti, IME Pay वा जुनसुकै बैंक एपले कोड स्क्यान गर्नुहोस्।',
            )}
          </li>
          <li>
            {request
              ? t(
                  `Enter ${rupees(request.amount_npr)} and write ${request.reference} in the remarks.`,
                  `${rupees(request.amount_npr)} लेख्नुहोस् र कैफियतमा ${request.reference} लेख्नुहोस्।`,
                )
              : t('Enter the amount shown above.', 'माथिको रकम लेख्नुहोस्।')}
          </li>
          <li>{t('Take a screenshot of the success screen.', 'सफल भएको स्क्रिनको स्क्रिनसट लिनुहोस्।')}</li>
        </ol>
        <p className="pay-save">
          <a className="button quiet" href={info.qr_image} download="hisaab-payment-qr.webp">
            <Download size={16} aria-hidden="true" />
            {t('Save the QR to this device', 'QR यो उपकरणमा सेभ गर्नुहोस्')}
          </a>
          <small>
            {t(
              'Paying from this same phone? Save the QR, then open it from your banking app’s “scan from gallery”.',
              'यही फोनबाट तिर्दै हुनुहुन्छ? QR सेभ गर्नुहोस्, अनि बैंक एपको “ग्यालरीबाट स्क्यान” मा खोल्नुहोस्।',
            )}
          </small>
        </p>
        <ErrorNotice error={paid.error} />
        <Button type="button" busy={busy || paid.isPending} disabled={!request} onClick={() => paid.mutate()}>
          {t('I have paid', 'मैले तिरें')}
        </Button>
      </div>
    </div>
  );
}

function ProofStep({
  request,
  back,
  onSent,
}: {
  request: PaymentRequest;
  back: () => void;
  onSent: (row: PaymentRequest) => void;
}) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const [image, setImage] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [fileError, setFileError] = useState('');
  const fileId = useId();
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const submit = useMutation({
    mutationFn: async (data: { payer_name: string; payer_phone: string }) => {
      if (image)
        await api<PaymentRequest>(`/billing/requests/${request.id}/proof`, {
          method: 'PUT',
          body: image,
          headers: { 'Content-Type': image.type || 'image/jpeg' },
        });
      return send<PaymentRequest>(`/billing/requests/${request.id}/submit`, data);
    },
    onSuccess: row => {
      onSent(row);
      cache.invalidateQueries({ queryKey: [me.tenant_id, '/billing'] });
      navigate(`/billing/checkout?plan=${row.plan}&period=${row.period}`, { replace: true });
    },
  });
  const pick = async (file: File | undefined) => {
    setFileError('');
    setImage(undefined);
    setPreview('');
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setFileError(t('Choose a PNG, JPEG or WebP screenshot.', 'PNG, JPEG वा WebP स्क्रिनसट रोज्नुहोस्।'));
      return;
    }
    try {
      const small = await shrink(file);
      setImage(small);
      setPreview(URL.createObjectURL(small));
    } catch {
      setFileError(
        t('That picture couldn’t be opened. Take the screenshot again.', 'त्यो तस्बिर खुलेन। फेरि स्क्रिनसट लिनुहोस्।'),
      );
    }
  };
  return (
    <form
      className="proof-step"
      onSubmit={e => {
        e.preventDefault();
        if (!image && !request.has_proof) {
          setFileError(t('Attach the payment screenshot.', 'भुक्तानीको स्क्रिनसट राख्नुहोस्।'));
          document.getElementById(fileId)?.focus();
          return;
        }
        const data = new FormData(e.currentTarget);
        submit.mutate({ payer_name: String(data.get('payer_name')), payer_phone: String(data.get('payer_phone')) });
      }}
    >
      <button type="button" className="link-button" onClick={back}>
        <ArrowLeft size={16} aria-hidden="true" />
        {t('Show the QR again', 'QR फेरि देखाउनुहोस्')}
      </button>
      <h2 id="checkout-step-title" ref={heading} tabIndex={-1}>
        {t('Send the screenshot', 'स्क्रिनसट पठाउनुहोस्')}
      </h2>
      <p>
        {t(
          'The success screen from your wallet or bank, showing the amount and the time. We use it to find your payment.',
          'वालेट वा बैंकको सफल भएको स्क्रिन, जसमा रकम र समय देखिन्छ। यसैले तपाईंको भुक्तानी खोजिन्छ।',
        )}
      </p>
      <div className={`field proof-drop${fileError ? ' has-error' : ''}`}>
        <label htmlFor={fileId}>
          {t('Payment screenshot', 'भुक्तानीको स्क्रिनसट')} <span aria-hidden="true">*</span>
        </label>
        <input
          id={fileId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-describedby={`${fileId}-note`}
          aria-invalid={fileError ? true : undefined}
          onChange={e => void pick(e.target.files?.[0])}
        />
        {preview ? (
          <img className="proof-preview" src={preview} alt={t('The screenshot you chose', 'तपाईंले रोजेको स्क्रिनसट')} />
        ) : (
          <ImageUp size={28} strokeWidth={1.4} aria-hidden="true" />
        )}
        {fileError ? (
          <small id={`${fileId}-note`} className="field-error" role="alert">
            {fileError}
          </small>
        ) : (
          <small id={`${fileId}-note`}>
            {request.has_proof && !image
              ? t(
                  'A screenshot is already attached. Choose another to replace it.',
                  'स्क्रिनसट राखिएको छ। बदल्न अर्को रोज्नुहोस्।',
                )
              : t(
                  'PNG, JPEG or WebP. Location and camera details are removed.',
                  'PNG, JPEG वा WebP। स्थान र क्यामेरा विवरण हटाइन्छ।',
                )}
          </small>
        )}
      </div>
      <div className="form-grid">
        <Field
          label={t('Name on the paying account', 'तिर्ने खाताको नाम')}
          name="payer_name"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
          defaultValue={request.payer_name || me.name}
        />
        <Field
          label={t('Phone number', 'फोन नम्बर')}
          name="payer_phone"
          type="tel"
          required
          inputMode="tel"
          autoComplete="tel"
          minLength={7}
          maxLength={20}
          defaultValue={request.payer_phone || me.company.phone || ''}
          hint={t(
            'We call this number only if we can’t match the payment.',
            'भुक्तानी मिलाउन नसकेमा मात्र यो नम्बरमा फोन गरिन्छ।',
          )}
        />
      </div>
      <p className="proof-summary">
        {t(
          `Sending proof for Hisaab ${request.plan_name}, ${rupees(request.amount_npr)}, reference ${request.reference}.`,
          `Hisaab ${request.plan_name}, ${rupees(request.amount_npr)}, सन्दर्भ ${request.reference} को प्रमाण पठाउँदै।`,
        )}
      </p>
      <ErrorNotice error={submit.error} />
      <Button type="submit" busy={submit.isPending}>
        {t('Send for checking', 'जाँचका लागि पठाउनुहोस्')}
      </Button>
    </form>
  );
}

function SentForChecking({ request, info }: { request: PaymentRequest; info: Checkout }) {
  const { t } = useApp();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const contact = [info.support_phone, info.support_whatsapp && `WhatsApp ${info.support_whatsapp}`, info.support_email]
    .filter(Boolean)
    .join(', ');
  return (
    <section className="panel sent-panel" aria-labelledby="sent-title">
      <h2 id="sent-title" ref={heading} tabIndex={-1}>
        {t('Payment sent for checking', 'भुक्तानी जाँचका लागि पठाइयो')}
      </h2>
      <p>
        {t(
          'We have your screenshot. A person at Tech Sangi matches it with the money received, then switches the plan on and emails you.',
          'तपाईंको स्क्रिनसट आएको छ। Tech Sangi का एक जनाले प्राप्त रकमसँग मिलाएर योजना सुरु गर्छन् र इमेल पठाउँछन्।',
        )}
      </p>
      <dl className="sent-facts">
        <div>
          <dt>{t('Plan', 'योजना')}</dt>
          <dd>
            Hisaab {request.plan_name}, {periodName(request.period, t)}
          </dd>
        </div>
        <div>
          <dt>{t('Amount', 'रकम')}</dt>
          <dd>{rupees(request.amount_npr)}</dd>
        </div>
        <div>
          <dt>{t('Reference', 'सन्दर्भ')}</dt>
          <dd className="plan-ref">{request.reference}</dd>
        </div>
        <div>
          <dt>{t('Status', 'स्थिति')}</dt>
          <dd>
            <StatusLabel status={request.status} />
          </dd>
        </div>
      </dl>
      <p>
        {info.review_time} {t('Hours:', 'समय:')} {info.hours}.
      </p>
      <p>
        {t(
          'Keep working meanwhile: nothing changes in your books while we check.',
          'जाँच हुँदासम्म काम गरिरहनुहोस्: तपाईंको हिसाबमा केही परिवर्तन हुँदैन।',
        )}
      </p>
      {contact && (
        <p>
          {t('Questions about this payment:', 'यो भुक्तानीबारे प्रश्न:')} {contact}
        </p>
      )}
      <div className="sent-actions">
        <Link className="button" to="/">
          {t('Back to work', 'काममा फर्कनुहोस्')}
        </Link>
        <Link className="button quiet" to="/settings?tab=plan">
          {t('See the plan', 'योजना हेर्नुहोस्')}
        </Link>
      </div>
    </section>
  );
}
