/* The plan notice at the top of every page: read-only after the plan ends or is paused, and a
   reminder to the Owner in the last week. Kept out of web/billing so the shell doesn't load that page. */
import { Link } from 'react-router-dom';
import { useApp } from './context';

export function PlanBanner() {
  const { t, me } = useApp();
  const plan = me.plan;
  if (!plan) return null;
  const owner = me.role === 'Owner';
  if (plan.read_only)
    return (
      <div className="notice warning plan-banner" role="status">
        <p>
          {plan.status === 'suspended'
            ? t(
                'Tech Sangi paused this account. You can view and export everything, but not make changes.',
                'Tech Sangi ले यो खाता रोकेको छ। सबै हेर्न र निकाल्न मिल्छ, तर परिवर्तन गर्न मिल्दैन।',
              )
            : t(
                `Your plan ended on ${plan.ends_on}. You can view and export everything; renew to make changes.`,
                `तपाईंको योजना ${plan.ends_on} मा सकियो। सबै हेर्न र निकाल्न मिल्छ; परिवर्तन गर्न नवीकरण गर्नुहोस्।`,
              )}
        </p>
        {owner && plan.status !== 'suspended' && (
          <Link className="button" to="/settings?tab=plan">
            {t('Renew', 'नवीकरण गर्नुहोस्')}
          </Link>
        )}
      </div>
    );
  if (owner && plan.days_left !== null && plan.days_left <= 7 && ['trial', 'active'].includes(plan.status))
    return (
      <div className="notice info plan-banner" role="status">
        <p>
          {plan.days_left === 0
            ? t(`Your ${plan.plan_name.toLowerCase()} ends today.`, `तपाईंको ${plan.plan_name} आज सकिन्छ।`)
            : t(
                `Your ${plan.plan_name.toLowerCase()} ends in ${plan.days_left} day${plan.days_left === 1 ? '' : 's'}, on ${plan.ends_on}.`,
                `तपाईंको ${plan.plan_name} ${plan.days_left} दिनमा, ${plan.ends_on} मा सकिन्छ।`,
              )}
        </p>
        <Link className="button quiet" to="/settings?tab=plan">
          {t('Choose a plan', 'योजना रोज्नुहोस्')}
        </Link>
      </div>
    );
  return null;
}

/* The Owner's trial counter in the sidebar, shown for the whole trial rather than only its last week, so the
   end never comes as a surprise. It turns to the warning colour in the last 7 days. */
export function TrialCounter() {
  const { t, me } = useApp();
  const plan = me.plan;
  if (!plan || me.role !== 'Owner' || plan.status !== 'trial' || plan.days_left === null) return null;
  const days = plan.days_left;
  const soon = days <= 7;
  return (
    <Link to="/settings?tab=plan" className={`trial-counter${soon ? ' soon' : ''}`}>
      <span className="trial-counter-days">{days}</span>
      <span>
        <strong>
          {days === 0
            ? t('Last day of your free trial', 'निःशुल्क परीक्षणको अन्तिम दिन')
            : t(`day${days === 1 ? '' : 's'} left in your free trial`, 'दिन बाँकी, निःशुल्क परीक्षण')}
        </strong>
        <small>{t('Choose a plan', 'योजना रोज्नुहोस्')}</small>
      </span>
    </Link>
  );
}
