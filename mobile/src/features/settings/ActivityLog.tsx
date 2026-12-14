import { FlatList, View } from 'react-native';
import { useApp, useData } from '../../lib/session';
import { Empty, QueryView, Sheet, Skeleton, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

type Entry = { id: string; action: string; record_id: string; details: Record<string, unknown> | null; user_id: string | null; user_name: string | null; created_at: string };

/* What each recorded action means, in the words an owner would use. Unknown ones show as recorded. */
const actions: Record<string, [string, string]> = {
  'advance.applied': ['Applied an advance payment', 'अग्रिम भुक्तानी मिलाइयो'],
  'bank.imported': ['Imported a bank statement', 'बैंक विवरण आयात गरियो'],
  'bank.matched': ['Matched a bank line', 'बैंक लाइन मिलाइयो'],
  'company.accounting_style': ['Changed the accounting style', 'लेखा शैली बदलियो'],
  'company.created': ['Created the company', 'कम्पनी बनाइयो'],
  'company.units': ['Changed the units list', 'एकाइ सूची बदलियो'],
  'company.updated': ['Changed company details', 'कम्पनी विवरण बदलियो'],
  'contact.created': ['Added a contact', 'सम्पर्क थपियो'],
  'contact.updated': ['Changed a contact', 'सम्पर्क बदलियो'],
  'draft.created': ['Saved a draft', 'मस्यौदा राखियो'],
  'draft.updated': ['Changed a draft', 'मस्यौदा बदलियो'],
  'export.workbook': ['Downloaded an Excel backup', 'एक्सेल ब्याकअप डाउनलोड गरियो'],
  'import.committed': ['Imported records', 'अभिलेख आयात गरियो'],
  'import.previewed': ['Checked an import file', 'आयात फाइल जाँचियो'],
  'job.updated': ['Changed a job status', 'कामको अवस्था बदलियो'],
  'payment.allocated': ['Matched a payment to bills', 'भुक्तानी बीजकसँग मिलाइयो'],
  'period.locked': ['Closed an accounting period', 'लेखा अवधि बन्द गरियो'],
  'product.created': ['Added a product', 'वस्तु थपियो'],
  'product.updated': ['Changed a product', 'वस्तु बदलियो'],
  'transaction.posted': ['Posted a transaction', 'कारोबार प्रविष्ट गरियो'],
  'transaction.voided': ['Voided a transaction', 'कारोबार रद्द गरियो'],
  'user.created': ['Added a team member', 'टोली सदस्य थपियो'],
  'user.deleted': ['Deleted their account', 'आफ्नो खाता मेटाइयो'],
  'user.password_changed': ['Changed their password', 'आफ्नो पासवर्ड बदलियो'],
  'user.password_reset': ['Set a temporary password', 'अस्थायी पासवर्ड राखियो'],
  'user.password_reset_by_email': ['Reset a password by email', 'इमेलबाट पासवर्ड रिसेट गरियो'],
  'user.updated': ['Changed a team member', 'टोली सदस्य बदलियो'],
  'warehouse.backfill_dismissed': ['Dismissed the warehouse notice', 'गोदाम सूचना हटाइयो'],
  'warehouse.created': ['Added a warehouse', 'गोदाम थपियो'],
};

function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Nepal time, whatever the phone's zone is set to: the books follow Nepal days.
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

function EntryRow({ entry, last }: { entry: Entry; last: boolean }) {
  const { t, colors } = useApp();
  const label = actions[entry.action] ? t(...actions[entry.action]) : entry.action;
  const who = entry.user_name ?? t('Former user', 'पूर्व प्रयोगकर्ता');
  return <View style={{ paddingVertical: space.md, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.rule, gap: 2 }}>
    <Txt weight="semibold">{label}</Txt>
    <Txt size="small" color={colors.muted}>{who}, {when(entry.created_at)}</Txt>
  </View>;
}

/* The Owner's record of who changed what (last 500 entries, newest first). */
export function ActivityLog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, colors } = useApp();
  const query = useData<Entry[]>('/audit', visible);
  return <Sheet visible={visible} onClose={onClose} title={t('Activity log', 'गतिविधि अभिलेख')} full>
    <View style={{ paddingHorizontal: space.lg, flexShrink: 1 }}>
      <QueryView query={query} loading={<Skeleton rows={5}/>}>{rows => rows.length === 0
        ? <Empty title={t('Nothing recorded yet', 'अहिलेसम्म केही अभिलेख छैन')} description={t('Changes to the books, team and settings appear here as people make them.', 'लेखा, टोली र सेटिङमा भएका परिवर्तन यहाँ देखिन्छन्।')}/>
        : <FlatList data={rows} keyExtractor={r => r.id} renderItem={({ item, index }) => <EntryRow entry={item} last={index === rows.length - 1}/>}
            ListHeaderComponent={<Txt size="small" color={colors.muted}>{t('The latest 500 changes, newest first. Times are Nepal time.', 'पछिल्ला ५०० परिवर्तन, नयाँ पहिले। समय नेपालको हो।')}</Txt>}/>}
      </QueryView>
    </View>
  </Sheet>;
}
