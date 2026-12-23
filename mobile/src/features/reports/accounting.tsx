import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ChevronDown, ChevronUp, FileUp } from 'lucide-react-native';
import { send, type Contact, type Doc, type Journal, type Summary } from '../../lib/api';
import { npr } from '../../lib/format';
import { can } from '../../lib/kinds';
import { refreshCompany, useApp, useData } from '../../lib/session';
import { Button, Card, Chip, ChipRow, DateText, Empty, ErrorNotice, Field, Notice, Pair, QueryView, Row, Sheet, SwitchRow, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';

const PAGE = 40;
const ACCOUNT_NAMES: Record<string, [string, string]> = { '1000': ['cash', 'नगद'], '1010': ['bank', 'बैंक'] };

export const canManageBooks = (role: string) => role === 'Owner' || role === 'Accountant';

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const { t } = useApp();
  if (shown >= total) return null;
  return <Button variant="quiet" title={t(`Show more (${total - shown} left)`, `थप देखाउनुहोस् (${total - shown} बाँकी)`)} onPress={onMore}/>;
}

/* Cash and bank as the summary has them, for both modes. */
export function Balances() {
  const { t, me, colors } = useApp();
  const summary = useData<Summary>('/reports/summary');
  const s = summary.data;
  const healthy = !s || (s.checks.journal_balanced && s.checks.inventory_reconciled);
  return <View style={{ gap: space.md }}>
    {!healthy && <Notice tone="warning">{t('Your books need a check: the ledger or stock control does not agree. Ask your accountant, or review the trial balance.', 'तपाईंको लेखा जाँच्नुपर्छ: खाता वा मौज्दात मिलेन। लेखापाललाई सोध्नुहोस्, वा सन्तुलन परीक्षण हेर्नुहोस्।')}</Notice>}
    <Card style={{ gap: 0, paddingVertical: space.sm }}>
      <Pair label={t('Cash in drawer', 'दराजमा नगद')} value={npr(s?.cash_in_hand)}/>
      <Txt size="tiny" color={colors.muted}>{t('Should match your till when you count it', 'गन्दा गल्लासँग मिल्नुपर्छ')}</Txt>
      <Pair label={t('Bank and QR', 'बैंक र QR')} value={npr(s?.bank)}/>
    </Card>
    <Card style={{ gap: 0, paddingVertical: space.sm }}>
      <Txt size="small" weight="semibold" color={colors.muted} style={{ paddingBottom: space.xs }}>{t('This month', 'यो महिना')}</Txt>
      <Pair label={t('QR and cheque received', 'QR र चेक प्राप्त')} value={npr(s?.bank_received)}/>
      <Pair label={t('QR and cheque paid out', 'QR र चेक भुक्तानी')} value={npr(s?.bank_paid)}/>
      <Pair label={t('Spent on expenses', 'खर्च')} value={npr(s?.expenses)}/>
      {me.company.vat_registered && <>
        <Pair label={t('VAT collected', 'उठेको VAT')} value={npr(s?.vat_collected)}/>
        <Txt size="tiny" color={colors.muted}>{t('Owed to IRD, before VAT on purchases', 'IRD लाई तिर्नुपर्ने, खरिदको VAT घटाउनुअघि')}</Txt>
      </>}
    </Card>
  </View>;
}

/* Advanced mode: every posted journal, opening to its debit and credit lines. */
export function Journals() {
  const { t, me, colors } = useApp();
  const query = useData<Journal[]>('/journals');
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  return <View style={{ gap: space.md }}>
    {canManageBooks(me.role) && can(me, 'journal') && <Button title={t('New journal', 'नयाँ जर्नल')} onPress={() => router.push('/new/journal')}/>}
    <QueryView query={query}>{rows => rows.length ? <>
      <Card style={{ paddingVertical: 0 }}>
        {rows.slice(0, shown).map((j, i) => <JournalItem key={j.id} journal={j} open={open === j.id} onToggle={() => setOpen(open === j.id ? null : j.id)} last={i === Math.min(shown, rows.length) - 1}/>)}
      </Card>
      <More shown={shown} total={rows.length} onMore={() => setShown(n => n + PAGE)}/>
    </> : <Empty title={t('No posted entries yet', 'प्रविष्टि छैन')} description={t('Post a sale, purchase or expense and its balanced journal appears here.', 'बिक्री, खरिद वा खर्च प्रविष्ट गर्दा मिलेको जर्नल यहाँ देखिन्छ।')}/>}</QueryView>
    <Txt size="small" color={colors.muted}>{t('Tap an entry to see the accounts it moved.', 'खाता हेर्न प्रविष्टि थिच्नुहोस्।')}</Txt>
  </View>;
}

function JournalItem({ journal, open, onToggle, last }: { journal: Journal; open: boolean; onToggle: () => void; last: boolean }) {
  const { t, colors } = useApp();
  const date = useDateLabel(journal.date);
  const total = journal.entries.reduce((s, x) => s + Number(x.debit), 0);
  const Icon = open ? ChevronUp : ChevronDown;
  return <View style={{ borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${journal.description}, ${date}, ${npr(total)}`} onPress={onToggle}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.md, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1 }}>
        <Txt weight="semibold" numberOfLines={2}>{journal.description}</Txt>
        <Txt size="small" color={colors.muted}>{date}</Txt>
      </View>
      <Txt numeric weight="bold">{npr(total)}</Txt>
      <Icon size={18} color={colors.muted}/>
    </Pressable>
    {open && <View style={{ paddingBottom: space.md, gap: 2 }}>
      {journal.entries.map((e, i) => <View key={i} style={{ flexDirection: 'row', gap: space.md, paddingVertical: 4 }}>
        <Txt size="small" style={{ flex: 1, paddingLeft: Number(e.credit) ? space.lg : 0 }} numberOfLines={2}>{e.account} {e.name}</Txt>
        <Txt size="small" numeric color={colors.muted}>{Number(e.debit) ? t('Dr', 'डे') : t('Cr', 'क्रे')}</Txt>
        <Txt size="small" numeric weight="semibold" style={{ minWidth: 96, textAlign: 'right' }}>{npr(Number(e.debit) || Number(e.credit))}</Txt>
      </View>)}
      {journal.document_id ? <Button variant="ghost" small title={t('Open transaction', 'कारोबार खोल्नुहोस्')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => router.push(`/documents/${journal.document_id}`)}/> : null}
    </View>}
  </View>;
}

/* Simple mode (the website's Money flow): one line per cash or bank movement. */
const PREFIX: Record<string, [string, string]> = {
  INV: ['Sale', 'बिक्री'], REC: ['Payment received', 'भुक्तानी प्राप्त'], PAY: ['Paid to supplier', 'आपूर्तिकर्तालाई भुक्तानी'],
  EXP: ['Expense', 'खर्च'], CN: ['Refund to customer', 'ग्राहकलाई फिर्ता'], PR: ['Refund from supplier', 'आपूर्तिकर्ताबाट फिर्ता'],
  OB: ['Starting balance', 'सुरु मौज्दात'], JV: ['Adjustment', 'समायोजन'], MV: ['Money moved', 'रकम सारिएको'],
};
type Movement = { id: string; documentId: string; date: string; number: string; prefix: string; contactId: string | null; method: 'cash' | 'qr'; amount: number };
function toMovements(journals: Journal[]): Movement[] {
  const rows: Movement[] = [];
  for (const j of journals) {
    const number = j.description.split(' ')[0] ?? '';
    const contactId = j.entries.find(e => e.contact_id)?.contact_id ?? null;
    j.entries.forEach((e, i) => {
      if (e.account !== '1000' && e.account !== '1010') return;
      rows.push({ id: `${j.id}-${i}`, documentId: j.document_id, date: j.date, number, prefix: number.split('-')[0], contactId, method: e.account === '1000' ? 'cash' : 'qr', amount: Number(e.debit) - Number(e.credit) });
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export function MoneyInOut() {
  const { t, me } = useApp();
  const journals = useData<Journal[]>('/journals');
  const contacts = useData<Contact[]>('/contacts');
  const names = useMemo(() => new Map((contacts.data ?? []).map(c => [c.id, c.name])), [contacts.data]);
  const [filter, setFilter] = useState<'all' | 'cash' | 'qr'>('all');
  const [shown, setShown] = useState(PAGE);
  return <View style={{ gap: space.md }}>
    {canManageBooks(me.role) && can(me, 'expense') && <Button title={t('Record expense', 'खर्च लेख्नुहोस्')} onPress={() => router.push('/new/expense')}/>}
    <ChipRow>
      {([['all', 'All', 'सबै'], ['cash', 'Cash', 'नगद'], ['qr', 'QR and cheque', 'QR र चेक']] as const).map(([k, en, ne]) => <Chip key={k} label={t(en, ne)} selected={filter === k} onPress={() => { setFilter(k); setShown(PAGE); }}/>)}
    </ChipRow>
    <QueryView query={journals}>{data => {
      const rows = toMovements(data).filter(x => filter === 'all' || x.method === filter);
      if (!rows.length) return <Empty title={t('Nothing recorded yet', 'केही लेखिएको छैन')} description={t('Sales and expenses you record appear here.', 'तपाईंले लेखेका बिक्री र खर्च यहाँ देखिन्छन्।')}/>;
      return <>
        <Card style={{ paddingVertical: 0 }}>{rows.slice(0, shown).map((r, i) => <MovementRow key={r.id} row={r} who={r.contactId ? names.get(r.contactId) : undefined} last={i === Math.min(shown, rows.length) - 1}/>)}</Card>
        <More shown={shown} total={rows.length} onMore={() => setShown(n => n + PAGE)}/>
      </>;
    }}</QueryView>
  </View>;
}

function MovementRow({ row, who, last }: { row: Movement; who?: string; last: boolean }) {
  const { t } = useApp();
  const date = useDateLabel(row.date);
  const what = PREFIX[row.prefix] ? t(...PREFIX[row.prefix]) : row.number;
  const how = row.method === 'cash' ? t('Cash', 'नगद') : t('QR or cheque', 'QR वा चेक');
  return <Row title={who ? `${what}, ${who}` : what} detail={`${date}  ${row.number}`} right={`${row.amount >= 0 ? '+ ' : '− '}${npr(Math.abs(row.amount))}`} rightDetail={how}
    tone={row.amount >= 0 ? 'success' : undefined} last={last} onPress={row.documentId ? () => router.push(`/documents/${row.documentId}`) : undefined}/>;
}

/* Money moved between cash and bank, or between warehouses (cash_transfer documents). */
export function MoneyMoves() {
  const { t, me } = useApp();
  const query = useData<Doc[]>('/documents?kind=cash_transfer');
  const [shown, setShown] = useState(PAGE);
  const allowed = canManageBooks(me.role) && can(me, 'cash_transfer') && me.warehouses.length > 1;
  return <View style={{ gap: space.md }}>
    {allowed && <Button title={t('Move money', 'रकम सार्नुहोस्')} onPress={() => router.push('/new/cash_transfer')}/>}
    <QueryView query={query}>{rows => rows.length ? <>
      <Card style={{ paddingVertical: 0 }}>{rows.slice(0, shown).map((d, i) => <MoveRow key={d.id} doc={d} last={i === Math.min(shown, rows.length) - 1}/>)}</Card>
      <More shown={shown} total={rows.length} onMore={() => setShown(n => n + PAGE)}/>
    </> : <Empty title={t('No money moved yet', 'अहिलेसम्म रकम सारिएको छैन')} description={me.warehouses.length > 1
      ? t('When cash or bank money goes from one warehouse to another, it is listed here.', 'एउटा गोदामबाट अर्कोमा नगद वा बैंक रकम सार्दा यहाँ देखिन्छ।')
      : t('Moving money between warehouses needs a second warehouse.', 'गोदामबीच रकम सार्न दोस्रो गोदाम चाहिन्छ।')}/>}</QueryView>
  </View>;
}

function MoveRow({ doc, last }: { doc: Doc; last: boolean }) {
  const { t, me } = useApp();
  const date = useDateLabel(doc.date);
  const p = doc.payload as { from_account?: string; to_account?: string; destination_id?: string | null };
  const wh = (id: string | null | undefined) => me.warehouses.find(w => w.id === id)?.name;
  const acc = (code?: string) => code && ACCOUNT_NAMES[code] ? t(...ACCOUNT_NAMES[code]) : code ?? '';
  const from = [wh(doc.warehouse_id), acc(p.from_account)].filter(Boolean).join(' ');
  const to = [wh(p.destination_id ?? doc.warehouse_id), acc(p.to_account)].filter(Boolean).join(' ');
  const title = from && to ? t(`From ${from} to ${to}`, `${from} बाट ${to} मा`) : t('Money moved', 'रकम सारिएको');
  const state = doc.status === 'draft' ? t('Draft', 'मस्यौदा') : doc.status === 'void' ? t('Void', 'रद्द') : undefined;
  return <Row title={title} detail={`${date}  ${doc.number ?? ''}`} right={npr(doc.total)} rightDetail={state} tone={doc.status === 'draft' ? 'warning' : undefined}
    last={last} onPress={() => router.push(`/documents/${doc.id}`)}/>;
}

/* Bank reconciliation: import the bank's CSV, then tie each line to the posted transaction it belongs to. */
type BankRow = { id: string; account: string; date: string; description: string; amount: string; document_id: string | null };

export function BankReconciliation() {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const rowsQuery = useData<BankRow[]>('/bank-statements');
  const journals = useData<Journal[]>('/journals');
  const allowed = canManageBooks(me.role);
  const [filter, setFilter] = useState<'open' | 'matched' | 'all'>('open');
  const [csv, setCsv] = useState<{ name: string; text: string; lines: number } | null>(null);
  const [pickError, setPickError] = useState('');
  const [matching, setMatching] = useState<BankRow | null>(null);
  const [shown, setShown] = useState(PAGE);

  const upload = useMutation({
    mutationFn: (text: string) => send<unknown[]>('/bank-statements', { account: '1010', csv: text }),
    onSuccess: async () => { setCsv(null); await refreshCompany(cache, me.tenant_id); },
  });

  const pick = async () => {
    setPickError(''); upload.reset();
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const text = await new File(asset.uri).text();
      const lines = text.split(/\r?\n/).filter(l => l.trim()).length - 1;
      if (lines < 1) { setPickError(t('That file has no statement lines under the header.', 'त्यो फाइलमा शीर्षकमुनि कुनै लाइन छैन।')); return; }
      if (!/date/i.test(text.split(/\r?\n/)[0] ?? '') || !/amount/i.test(text.split(/\r?\n/)[0] ?? '')) { setPickError(t('The first line must name the columns: date, description, amount.', 'पहिलो लाइनमा स्तम्भका नाम हुनुपर्छ: date, description, amount।')); return; }
      setCsv({ name: asset.name, text, lines });
    } catch {
      setPickError(t('Could not read that file. Choose a CSV saved from your bank.', 'त्यो फाइल पढ्न सकिएन। बैंकबाट सेभ गरेको CSV छान्नुहोस्।'));
    }
  };

  return <View style={{ gap: space.md }}>
    {allowed && <Card>
      <Txt weight="bold" accessibilityRole="header">{t('Import a bank statement', 'बैंक विवरण आयात')}</Txt>
      <Txt size="small" color={colors.ink2}>{t('A CSV file with the columns date, description, amount, and optionally reference. Deposits are positive, withdrawals negative. Dates as YYYY-MM-DD.', 'date, description, amount र वैकल्पिक reference स्तम्भ भएको CSV। जम्मा धनात्मक, निकासा ऋणात्मक। मिति YYYY-MM-DD मा।')}</Txt>
      {pickError ? <Notice tone="error">{pickError}</Notice> : null}
      <ErrorNotice error={upload.error}/>
      {upload.isSuccess && <Notice tone="success">{t('Statement imported. Match each line to a posted transaction below.', 'विवरण आयात भयो। तलका प्रत्येक लाइन प्रविष्ट कारोबारसँग मिलाउनुहोस्।')}</Notice>}
      {csv ? <View style={{ gap: space.sm }}>
        <Pair label={t('File', 'फाइल')} value={csv.name}/>
        <Pair label={t('Lines', 'लाइन')} value={String(csv.lines)}/>
        <Button title={t(`Import ${csv.lines} lines`, `${csv.lines} लाइन आयात गर्नुहोस्`)} busy={upload.isPending} onPress={() => upload.mutate(csv.text)}/>
        <Button variant="ghost" small title={t('Choose a different file', 'अर्को फाइल छान्नुहोस्')} disabled={upload.isPending} onPress={pick}/>
      </View> : <Button variant="quiet" icon={<FileUp size={18} color={colors.ink}/>} title={t('Choose CSV file', 'CSV फाइल छान्नुहोस्')} onPress={pick}/>}
    </Card>}
    <ChipRow>
      {([['open', 'Not matched', 'मिलान बाँकी'], ['matched', 'Matched', 'मिलान भयो'], ['all', 'All', 'सबै']] as const).map(([k, en, ne]) => <Chip key={k} label={t(en, ne)} selected={filter === k}
        count={rowsQuery.data ? rowsQuery.data.filter(r => k === 'all' || (k === 'open' ? !r.document_id : !!r.document_id)).length : undefined} onPress={() => { setFilter(k); setShown(PAGE); }}/>)}
    </ChipRow>
    <QueryView query={rowsQuery}>{all => {
      if (!all.length) return <Empty title={t('No bank statement imported', 'बैंक विवरण छैन')} description={allowed ? t('Import the CSV your bank gives you, then match each line to your books.', 'बैंकले दिएको CSV आयात गर्नुहोस्, अनि प्रत्येक लाइन लेखासँग मिलाउनुहोस्।') : t('The owner or accountant imports bank statements.', 'मालिक वा लेखापालले बैंक विवरण आयात गर्छन्।')}/>;
      const rows = all.filter(r => filter === 'all' || (filter === 'open' ? !r.document_id : !!r.document_id));
      if (!rows.length) return <Empty title={filter === 'open' ? t('Every line is matched', 'सबै लाइन मिलान भइसके') : t('Nothing matched yet', 'अहिलेसम्म केही मिलान भएको छैन')}/>;
      return <>
        <Card style={{ paddingVertical: 0 }}>{rows.slice(0, shown).map((r, i) => <BankLine key={r.id} row={r} last={i === Math.min(shown, rows.length) - 1}
          onPress={r.document_id ? () => router.push(`/documents/${r.document_id}`) : allowed ? () => setMatching(r) : undefined}/>)}</Card>
        <More shown={shown} total={rows.length} onMore={() => setShown(n => n + PAGE)}/>
      </>;
    }}</QueryView>
    <MatchSheet row={matching} journals={journals.data ?? []} loading={journals.isPending} onClose={() => setMatching(null)}/>
  </View>;
}

function BankLine({ row, last, onPress }: { row: BankRow; last: boolean; onPress?: () => void }) {
  const { t } = useApp();
  const date = useDateLabel(row.date);
  const amount = Number(row.amount);
  return <Row title={row.description || t('No description', 'विवरण छैन')} detail={date} right={`${amount >= 0 ? '+ ' : '− '}${npr(Math.abs(amount))}`}
    rightDetail={row.document_id ? t('Matched', 'मिलान भयो') : t('Not matched', 'मिलान बाँकी')} tone={row.document_id ? 'success' : 'warning'} last={last} onPress={onPress}/>;
}

/* Candidates: posted journals on the same day that moved exactly this signed amount through the account. */
function MatchSheet({ row, journals, loading, onClose }: { row: BankRow | null; journals: Journal[]; loading: boolean; onClose: () => void }) {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const [chosen, setChosen] = useState<string | null>(null);
  const match = useMutation({
    mutationFn: ({ id, doc }: { id: string; doc: string }) => send(`/bank-statements/${id}/match`, { document_id: doc }),
    onSuccess: async () => { setChosen(null); onClose(); await refreshCompany(cache, me.tenant_id); },
  });
  const candidates = useMemo(() => !row ? [] : journals.filter(j => j.date === row.date && j.document_id && Math.abs(j.entries.filter(e => e.account === row.account).reduce((s, e) => s + Number(e.debit) - Number(e.credit), 0) - Number(row.amount)) < 0.005), [row, journals]);
  const close = () => { setChosen(null); match.reset(); onClose(); };
  return <Sheet visible={!!row} onClose={close} title={t('Match to a transaction', 'कारोबारसँग मिलान')}>
    {row && <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
      <Card tone="mint" style={{ gap: 2 }}>
        <Txt weight="semibold">{row.description}</Txt>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><DateText value={row.date} size="small" color={colors.muted}/><Txt numeric weight="bold">{npr(row.amount)}</Txt></View>
      </Card>
      {loading ? <Txt color={colors.muted}>{t('Looking for transactions…', 'कारोबार खोज्दै…')}</Txt>
        : candidates.length ? <View>
          <Txt size="small" color={colors.muted}>{t('Posted transactions on the same day for exactly this amount:', 'उही दिन ठ्याक्कै यही रकमका प्रविष्ट कारोबार:')}</Txt>
          {candidates.map((j, i) => <Pressable key={j.id} accessibilityRole="radio" accessibilityState={{ checked: chosen === j.document_id }} onPress={() => setChosen(j.document_id)}
            style={{ minHeight: 52, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: i === candidates.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: chosen === j.document_id ? colors.forest : colors.rule2, alignItems: 'center', justifyContent: 'center' }}>
              {chosen === j.document_id && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.forest }}/>}
            </View>
            <Txt style={{ flex: 1 }} numberOfLines={2}>{j.description}</Txt>
          </Pressable>)}
        </View>
        : <Notice>{t('No posted transaction on this day moved exactly this amount through the bank. Record the receipt, payment or expense first, dated the same day, then match it.', 'यो दिन बैंकमा ठ्याक्कै यति रकमको प्रविष्ट कारोबार छैन। पहिले उही मितिमा प्राप्ति, भुक्तानी वा खर्च लेख्नुहोस्, अनि मिलान गर्नुहोस्।')}</Notice>}
      <ErrorNotice error={match.error}/>
      {candidates.length > 0 && <Button title={t('Match this line', 'यो लाइन मिलान गर्नुहोस्')} disabled={!chosen} busy={match.isPending} onPress={() => chosen && match.mutate({ id: row.id, doc: chosen })}/>}
    </View>}
  </Sheet>;
}

/* Period lock: no posting on or before the date. Locks only move forward. */
export function PeriodLock() {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const locked = me.company.locked_through;
  const allowed = canManageBooks(me.role);
  const [through, setThrough] = useState(me.today);
  const [confirmed, setConfirmed] = useState(false);
  const label = useDateLabel(/^\d{4}-\d{2}-\d{2}$/.test(through) ? through : null);
  const lock = useMutation({
    mutationFn: () => send<{ locked_through: string }>('/periods/lock', { through }),
    onSuccess: async () => { setConfirmed(false); await cache.invalidateQueries({ queryKey: ['me'] }); await refreshCompany(cache, me.tenant_id); },
  });
  const error = !/^\d{4}-\d{2}-\d{2}$/.test(through) ? t('Use YYYY-MM-DD, for example 2026-07-16.', 'YYYY-MM-DD लेख्नुहोस्, जस्तै 2026-07-16।')
    : through > me.today ? t('You can lock up to today, not later.', 'आजसम्म मात्र बन्द गर्न सकिन्छ।')
    : locked && through < locked ? t('Locks only move forward. Choose a day after the current lock.', 'बन्द मिति अगाडि मात्र बढ्छ। हालको बन्द मितिपछिको दिन छान्नुहोस्।') : '';
  const ask = () => Alert.alert(t('Lock the books?', 'लेखा बन्द गर्ने?'),
    t(`No one will be able to post, edit or void anything dated ${label} or earlier. This cannot be undone in the app.`, `${label} वा अघिको मितिमा कसैले पनि कारोबार प्रविष्ट, सम्पादन वा रद्द गर्न सक्दैन। यो एपबाट उल्टाउन सकिँदैन।`),
    [{ text: t('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' }, { text: t('Lock', 'बन्द गर्नुहोस्'), style: 'destructive', onPress: () => lock.mutate() }]);
  return <View style={{ gap: space.md }}>
    <Card style={{ gap: 0, paddingVertical: space.sm }}>
      <Pair label={t('Books locked through', 'लेखा बन्द मिति')}>
        {locked ? <DateText value={locked} size="small" weight="semibold"/> : <Txt size="small" weight="semibold">{t('Nothing locked yet', 'अहिलेसम्म बन्द छैन')}</Txt>}
      </Pair>
    </Card>
    {!allowed ? <Notice>{t('The owner or accountant closes accounting periods.', 'मालिक वा लेखापालले लेखा अवधि बन्द गर्छन्।')}</Notice> : <Card>
      <Txt weight="bold" accessibilityRole="header">{t('Close an accounting period', 'लेखा अवधि बन्द')}</Txt>
      <Txt size="small" color={colors.ink2}>{t('Locking stops new postings and changes on or before the date. Reconcile the bank and export your reports first.', 'तोकिएको मितिसम्म नयाँ कारोबार र परिवर्तन रोकिन्छ। पहिले बैंक मिलान गरेर प्रतिवेदन निकाल्नुहोस्।')}</Txt>
      <Field label={t('Lock through (AD)', 'यो मितिसम्म बन्द (AD)')} value={through} onChangeText={v => { setThrough(v); setConfirmed(false); lock.reset(); }} placeholder="YYYY-MM-DD"
        keyboardType="numbers-and-punctuation" maxLength={10} autoCorrect={false} error={error} hint={error ? undefined : label}/>
      <SwitchRow label={t('I reviewed the reports and understand this lock cannot be reversed in the app.', 'प्रतिवेदन जाँचेँ र यो बन्द मिति एपबाट उल्टाउन सकिँदैन भन्ने बुझेँ।')} value={confirmed} onChange={setConfirmed}/>
      <ErrorNotice error={lock.error}/>
      {lock.isSuccess && <Notice tone="success">{t(`Books locked through ${label}.`, `${label} सम्म लेखा बन्द भयो।`)}</Notice>}
      <Button title={t(`Lock through ${label}`, `${label} सम्म बन्द गर्नुहोस्`)} variant="danger" disabled={!!error || !confirmed} busy={lock.isPending} onPress={ask}/>
    </Card>}
  </View>;
}
