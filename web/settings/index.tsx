import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context';
import { PageHeading, TabBar } from '../components';
import { Company } from './Company';
import { Team } from './Team';
import { ImportManager } from './ImportManager';
import { Periods } from './Periods';
import { AuditLog } from './AuditLog';
import { MyAccount } from './MyAccount';
import { DeleteAccount } from './DeleteAccount';
import { Assistant } from './Assistant';
import { PlanPanel } from '../shell/routes';

// Pricing by size sets these, so the server keeps them in every list.
export const AREA_UNITS = ['sq ft', 'sq m'];

export default function SettingsPage() {
  const { t, me, language } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'company';
  const finance = ['Owner', 'Accountant'].includes(me.role);
  const menu = [
    ...(me.role === 'Owner'
      ? [
          ['company', 'Company', 'कम्पनी'],
          ['team', 'Team & roles', 'टोली र भूमिका'],
        ]
      : []),
    ...(finance
      ? [
          ['imports', 'Data imports', 'अभिलेख आयात'],
          ['periods', 'Fiscal periods', 'लेखा अवधि'],
        ]
      : []),
    ...(me.role === 'Owner'
      ? [
          ['audit', 'Audit history', 'अभिलेख इतिहास'],
          ['assistant', 'Assistant', 'सहायक'],
        ]
      : []),
    ['plan', 'Plan', 'योजना'],
    ['account', 'My account', 'मेरो खाता'],
    ['help', 'Getting started', 'सुरुवात'],
  ];
  return (
    <>
      <PageHeading
        title={t('Settings', 'सेटिङ')}
        description={t('Your business details, team, and accounting controls.', 'व्यवसाय विवरण, टोली र लेखा नियन्त्रण।')}
      />
      <TabBar
        items={menu}
        value={tab}
        onChange={key => setParams({ tab: key })}
        label={t('Settings sections', 'सेटिङ खण्ड')}
      />
      {tab === 'company' && me.role === 'Owner' ? (
        <Company />
      ) : tab === 'team' && me.role === 'Owner' ? (
        <Team />
      ) : tab === 'imports' && finance ? (
        <ImportManager />
      ) : tab === 'periods' && finance ? (
        <Periods />
      ) : tab === 'audit' && me.role === 'Owner' ? (
        <AuditLog />
      ) : tab === 'assistant' && me.role === 'Owner' ? (
        <Assistant />
      ) : tab === 'plan' ? (
        <PlanPanel />
      ) : tab === 'account' ? (
        <>
          <MyAccount />
          <DeleteAccount />
        </>
      ) : (
        <section className="panel form-panel">
          <h2>{t('Get your business into balance', 'व्यवसायको हिसाब मिलाउनुहोस्')}</h2>
          <ol className="help-steps">
            <li>{t('Set your company details and add warehouses.', 'कम्पनी विवरण र गोदाम थप्नुहोस्।')}</li>
            <li>
              {t('Add or import products, customers, and suppliers.', 'वस्तु, ग्राहक र आपूर्तिकर्ता थप्नुहोस् वा आयात गर्नुहोस्।')}
            </li>
            <li>
              {t(
                'Enter opening balances and opening stock on the same cutover date. Do not include inventory in the opening journal; opening stock creates that ledger entry.',
                'एउटै सुरुवात मितिमा खाताको मौज्दात र सामान राख्नुहोस्। सामानको मूल्य सुरु जर्नलमा नराख्नुहोस्; सुरु मौज्दातले स्वतः लेख्छ।',
              )}
            </li>
            <li>
              {t(
                'Receive goods, record the supplier bill, and then sell from available stock.',
                'सामान प्राप्ति, आपूर्तिकर्ता बीजक र उपलब्ध मौज्दातबाट बिक्री प्रविष्ट गर्नुहोस्।',
              )}
            </li>
            <li>
              {t(
                'Allocate payments, reconcile your bank, and review reports before closing a period.',
                'रकम मिलान, बैंक मिलान र प्रतिवेदन जाँचपछि अवधि बन्द गर्नुहोस्।',
              )}
            </li>
          </ol>
          <p>
            <a href={language === 'ne' ? '/ne/guide' : '/guide'} target="_blank" rel="noopener">
              {t('Read the full user guide (opens in a new tab)', 'पूरा प्रयोगकर्ता गाइड पढ्नुहोस् (नयाँ ट्याबमा खुल्छ)')}
            </a>
          </p>
          <h3>{t('Production readiness', 'उत्पादन प्रयोगको तयारी')}</h3>
          <p>
            {t(
              'This release issues internal records. Live tax billing remains disabled. IRD requirements, software enlistment, CBMS contracts, accountant acceptance, encrypted backup restoration, and a supervised pilot must be verified before production tax use.',
              'यो संस्करणले आन्तरिक अभिलेख बनाउँछ। कर बीजक बन्द छ। उत्पादन कर प्रयोगअघि IRD प्रक्रिया, सफ्टवेयर सूचीकरण, CBMS, लेखापालको स्वीकृति, सुरक्षित ब्याकअप र परीक्षण आवश्यक छन्।',
            )}
          </p>
          <p>
            {t(
              'AI explanations are optional. Numeric insights work without an AI provider; the model cannot post transactions.',
              'AI व्याख्या वैकल्पिक हो। प्रदायकबिना पनि तथ्यमा आधारित अन्तर्दृष्टि चल्छ; AI ले कारोबार प्रविष्ट गर्न सक्दैन।',
            )}
          </p>
        </section>
      )}
    </>
  );
}
