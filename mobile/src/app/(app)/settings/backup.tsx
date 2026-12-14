import { useState } from 'react';
import { Download } from 'lucide-react-native';
import { downloadAndShare, MIME } from '../../../lib/files';
import { useApp } from '../../../lib/session';
import { Button, Card, ErrorNotice, Header, Notice, Screen, SectionTitle, Txt } from '../../../ui/kit';
import { NotAllowed } from '../../../features/settings/shared';

export default function Backup() {
  const { t, me, colors, warehouse } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  if (!['Owner', 'Accountant'].includes(me.role)) return <NotAllowed title={t('Excel backup', 'एक्सेल ब्याकअप')} who={t('the Owner or Accountant', 'मालिक वा लेखापाल')}/>;
  const viewed = me.warehouses.find(w => w.id === warehouse)?.name;

  async function download() {
    setBusy(true); setError(null); setDone(false);
    try {
      // company= makes the server refuse if this phone is now signed in to another company.
      const name = ['Hisaab backup', me.company.name, viewed, me.today].filter(Boolean).join(' - ') + '.xlsx';
      await downloadAndShare(`/exports/workbook?company=${encodeURIComponent(me.tenant_id)}`, name, MIME.xlsx, t('Save or send the Excel backup', 'एक्सेल ब्याकअप राख्नुहोस् वा पठाउनुहोस्'));
      setDone(true);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  return <>
    <Header title={t('Excel backup', 'एक्सेल ब्याकअप')} subtitle={me.company.name}/>
    <Screen>
      <Card>
        <SectionTitle title={t('Download a copy now', 'अहिले प्रति डाउनलोड गर्नुहोस्')}/>
        <Txt>{t('One Excel file with every record and the main reports: contacts, products, stock, transactions and their lines, the journal, trial balance, profit and loss, balance sheet, receivables and payables.', 'सबै अभिलेख र मुख्य प्रतिवेदन एउटै एक्सेल फाइलमा: सम्पर्क, वस्तु, मौज्दात, कारोबार र तिनका लाइन, जर्नल, सन्तुलन परीक्षण, नाफा-नोक्सान, वासलात, पाउनुपर्ने र तिर्नुपर्ने।')}</Txt>
        <Txt size="small" color={colors.muted}>{t('After it downloads, choose where it goes: Google Drive, Gmail, WhatsApp or Files. Keep copies somewhere other than this phone.', 'डाउनलोडपछि कहाँ राख्ने छान्नुहोस्: Google Drive, Gmail, WhatsApp वा Files। यो फोनबाहेक अर्को ठाउँमा पनि प्रति राख्नुहोस्।')}</Txt>
        {viewed && <Notice tone="warning">{t(`You are viewing ${viewed}, so this file covers ${viewed} only. Switch to all warehouses for the whole company.`, `तपाईं ${viewed} हेर्दै हुनुहुन्छ, त्यसैले यो फाइलमा ${viewed} मात्र छ। पूरै कम्पनीका लागि सबै गोदाम छान्नुहोस्।`)}</Notice>}
        <ErrorNotice error={error}/>
        {done && <Notice tone="success">{t('Backup ready. If you closed the share screen without choosing, download it again.', 'ब्याकअप तयार भयो। केही नछानी बन्द गर्नुभयो भने फेरि डाउनलोड गर्नुहोस्।')}</Notice>}
        <Button title={busy ? t('Preparing file…', 'फाइल तयार हुँदै…') : t('Download Excel file', 'एक्सेल फाइल डाउनलोड')} busy={busy} onPress={download}
          icon={busy ? undefined : <Download size={18} color={colors.onForest}/>}/>
      </Card>
      <Txt size="small" color={colors.muted}>{t('On a computer, the website can also keep one file updated every hour while it is open.', 'कम्प्युटरमा वेबसाइट खुला रहँदा एउटै फाइल हरेक घण्टा अद्यावधिक गर्न पनि सकिन्छ।')}</Txt>
    </Screen>
  </>;
}
