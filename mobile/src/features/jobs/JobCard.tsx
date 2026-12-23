import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarClock, Printer } from 'lucide-react-native';
import type { Doc } from '../../lib/api';
import { npr } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Button, Card, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';
import { dueText, nextStage, stageLabel, type Stage } from './stages';

type Line = { name?: string; product_id?: string; description?: string; quantity?: string };

/* One job on the board: who it's for, what's being made, when it's promised, and the next step. */
export function JobCard({ doc, nameOf, canMove, moving, sharing, onMove, onDate, onTicket }: {
  doc: Doc; nameOf: (l: Line) => string; canMove: boolean; moving: boolean; sharing: boolean;
  onMove: (to: Stage) => void; onDate: () => void; onTicket: () => void;
}) {
  const { t, me, colors } = useApp();
  const stage = (doc.job_status ?? 'received') as Stage;
  const next = nextStage(stage);
  const due = stage !== 'delivered' ? dueText(t, doc.delivery_date, me.today) : null;
  const dateLabel = useDateLabel(doc.delivery_date ?? null);
  const lines = ((doc.payload as { lines?: Line[] }).lines ?? []);
  const items = lines.slice(0, 2).map(l => `${nameOf(l)}${l.description ? ` (${l.description})` : ''}`).join(', ') + (lines.length > 2 ? t(`, and ${lines.length - 2} more`, `, र अरू ${lines.length - 2}`) : '');
  const owed = Number(doc.outstanding) > 0;
  const who = doc.contact_name || t('Walk-in customer', 'पैदल ग्राहक');
  const number = doc.number || t('Draft', 'मस्यौदा');
  const kind = doc.kind === 'quotation' ? t('Quotation', 'मूल्य प्रस्ताव') : t('Invoice', 'बीजक');

  return <Card onPress={() => router.push(`/documents/${doc.id}`)} accessibilityLabel={`${who}, ${kind} ${number}, ${due?.text ?? ''}`}>
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt weight="bold" numberOfLines={1}>{who}</Txt>
        <Txt size="small" color={colors.muted}>{kind} {number}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Txt weight="bold" numeric>{npr(doc.total)}</Txt>
        {owed && <Txt size="tiny" numeric color={colors.warning}>{t(`${npr(doc.outstanding)} due`, `${npr(doc.outstanding)} बाँकी`)}</Txt>}
      </View>
    </View>
    {items ? <Txt size="small" numberOfLines={2}>{items}</Txt> : null}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <CalendarClock size={15} color={due?.late ? colors.error : colors.muted}/>
      <Txt size="small" weight={due?.late ? 'semibold' : 'regular'} color={due?.late ? colors.error : colors.ink2}>
        {doc.delivery_date ? `${dateLabel}${due ? `, ${due.text.toLowerCase()}` : ''}` : t('No delivery date', 'दिने मिति छैन')}
      </Txt>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs }}>
      {next && canMove && <Button small variant="quiet" title={`${t('Move to', 'सार्नुहोस्:')} ${t(...stageLabel[next])}`} busy={moving} onPress={() => onMove(next)} style={{ flexGrow: 1 }}/>}
      {canMove && <Button small variant="ghost" title={doc.delivery_date ? t('Change date', 'मिति बदल्नुहोस्') : t('Set date', 'मिति राख्नुहोस्')} onPress={onDate}/>}
      <Button small variant="ghost" title={t('Job ticket', 'काम टिकट')} busy={sharing} onPress={onTicket} accessibilityLabel={t(`Share job ticket for ${number}`, `${number} को काम टिकट पठाउनुहोस्`)}
        icon={sharing ? undefined : <Printer size={16} color={colors.link}/>}/>
      {doc.kind === 'quotation' && !doc.converted_to && stage !== 'cancelled' && (me.document_kinds as string[]).includes('sale') &&
        <Button small variant="ghost" title={t('Turn into an invoice', 'बीजकमा बदल्नुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'sale', quote: doc.id } })}/>}
      {doc.kind === 'quotation' && !doc.converted_to && stage !== 'cancelled' && (me.document_kinds as string[]).includes('receipt') &&
        <Button small variant="ghost" title={Number(doc.advance_paid) > 0 ? t(`Take more advance (${npr(doc.advance_paid)} paid)`, `थप अग्रिम (${npr(doc.advance_paid)} लिइसकेको)`) : t('Take an advance', 'अग्रिम लिनुहोस्')}
          onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: 'receipt', advance: doc.id } })}/>}
      {canMove && (stage === 'cancelled' || stage === 'delivered'
        ? <Button small variant="ghost" title={t('Reopen job', 'काम फेरि खोल्नुहोस्')} busy={moving} onPress={() => onMove('received')}/>
        : <Button small variant="ghost" title={t('Cancel job', 'काम रद्द')} onPress={() => Alert.alert(t('Cancel this job?', 'यो काम रद्द गर्ने?'), t('The invoice itself is not changed. You can reopen the job later.', 'बीजक परिवर्तन हुँदैन। पछि फेरि खोल्न सकिन्छ।'),
            [{ text: t('Keep it', 'राख्नुहोस्'), style: 'cancel' }, { text: t('Cancel job', 'काम रद्द'), style: 'destructive', onPress: () => onMove('cancelled') }])}/>)}
    </View>
  </Card>;
}
