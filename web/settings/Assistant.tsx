/* Owner's controls for the assistant: on/off, the monthly token budget, this month's use, and the
   log of every request with what was proposed and who decided. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { useApp, useData } from '../context';
import { Button, ErrorNotice, Field, QueryState, Success, kindLabel } from '../components';
import type { Proposal } from '../assistant';

type Usage = {
  month: string;
  turns: number;
  tokens_in: number;
  tokens_cached: number;
  tokens_out: number;
  cost_usd: string;
  priced: boolean;
  budget: number;
  proposals: Record<'pending' | 'approved' | 'rejected' | 'expired', number>;
  enabled: boolean;
  feature: boolean;
  model: string;
  small_model: string | null;
};
type LogEntry = {
  id: string;
  user: string;
  created_at: string;
  first_message: string;
  tokens: number;
  proposals: (Proposal & { decided_by: string | null; decided_at: string | null })[];
};

const count = (n: number) => new Intl.NumberFormat('en-IN').format(n);
const STATUS: Record<string, [string, string]> = {
  pending: ['Waiting', 'कुर्दै'],
  approved: ['Approved', 'स्वीकृत'],
  rejected: ['Rejected', 'अस्वीकृत'],
  expired: ['Expired', 'म्याद सकियो'],
};

export function Assistant() {
  const { t } = useApp();
  const cache = useQueryClient();
  const usage = useData<Usage>('/assistant/usage');
  const log = useData<LogEntry[]>('/assistant/log');
  const [enabled, setEnabled] = useState(false);
  const [budget, setBudget] = useState('');
  useEffect(() => {
    if (usage.data) {
      setEnabled(usage.data.enabled);
      setBudget(String(usage.data.budget));
    }
  }, [usage.data]);
  const save = useMutation({
    mutationFn: () =>
      api('/assistant/settings', {
        method: 'PUT',
        body: JSON.stringify({ enabled, token_budget: Number(budget) || 0 }),
      }),
    onSuccess: () => cache.invalidateQueries(),
  });
  return (
    <>
      <QueryState query={usage}>
        {u => (
          <section className="panel form-panel">
            <h2>{t('Assistant', 'सहायक')}</h2>
            <p>
              {t(
                'Staff describe what happened in plain words and the assistant drafts the entry. Each entry waits for a person to approve it, using their own role’s permissions. It cannot make journals, opening balances, stock counts or settings changes, and it never deletes anything.',
                'कर्मचारीले भएको कुरा सामान्य भाषामा लेख्छन्, सहायकले प्रविष्टि तयार गर्छ। हरेक प्रविष्टि व्यक्तिले आफ्नो भूमिकाको अनुमतिमा स्वीकृत गरेपछि मात्र हुन्छ। यसले जर्नल, सुरु मौज्दात, मौज्दात गणना वा सेटिङ बदल्न सक्दैन, र केही पनि मेटाउँदैन।',
              )}
            </p>
            {!u.feature && (
              <p className="notice warning">
                {t(
                  'The assistant is not set up on this server (AI_AGENT_ENABLED and the AI provider). You can turn it on here; it starts working once the server is set up.',
                  'यो सर्भरमा सहायक सेटअप भएको छैन। यहाँ खोल्न सक्नुहुन्छ; सर्भर तयार भएपछि चल्छ।',
                )}
              </p>
            )}
            <label className="checkbox-field">
              <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
              {t('Let my team use the assistant', 'मेरो टोलीलाई सहायक प्रयोग गर्न दिनुहोस्')}
            </label>
            <Field
              label={t('Monthly token budget', 'मासिक टोकन सीमा')}
              type="number"
              min={0}
              step={100000}
              value={budget}
              onChange={e => setBudget(e.target.value)}
              hint={t(
                'When this month’s tokens reach the budget, the assistant pauses until next month. A typical request uses about 6,000.',
                'यो महिनाको टोकन सीमामा पुगेपछि अर्को महिनासम्म सहायक रोकिन्छ। एउटा सामान्य अनुरोधमा करिब ६,००० लाग्छ।',
              )}
            />
            <ErrorNotice error={save.error} />
            {save.isSuccess && <Success>{t('Saved.', 'सेभ भयो।')}</Success>}
            <Button busy={save.isPending} onClick={() => save.mutate()}>
              {t('Save', 'सेभ गर्नुहोस्')}
            </Button>
            <h3>{t('This month', 'यो महिना')}</h3>
            <dl className="usage-list">
              <div>
                <dt>{t('Requests', 'अनुरोध')}</dt>
                <dd>{count(u.turns)}</dd>
              </div>
              <div>
                <dt>{t('Tokens used', 'प्रयोग भएको टोकन')}</dt>
                <dd>
                  {count(u.tokens_in + u.tokens_out)} / {count(u.budget)}
                </dd>
              </div>
              <div>
                <dt>{t('Of which read from cache', 'क्यासबाट पढिएको')}</dt>
                <dd>{count(u.tokens_cached)}</dd>
              </div>
              <div>
                <dt>{t('Estimated cost', 'अनुमानित खर्च')}</dt>
                <dd>
                  {u.priced
                    ? `US$ ${u.cost_usd}`
                    : t('Add prices on the server to estimate', 'अनुमानका लागि सर्भरमा मूल्य राख्नुहोस्')}
                </dd>
              </div>
              <div>
                <dt>{t('Slips approved / rejected', 'स्वीकृत / अस्वीकृत पर्ची')}</dt>
                <dd>
                  {u.proposals.approved} / {u.proposals.rejected}
                </dd>
              </div>
            </dl>
          </section>
        )}
      </QueryState>
      <QueryState query={log}>
        {rows => (
          <section className="panel">
            <h2>{t('Assistant log', 'सहायक अभिलेख')}</h2>
            <p className="muted">
              {t(
                'Every request and every decision. The words of a request are removed after a year; what was approved or rejected, by whom, stays.',
                'हरेक अनुरोध र निर्णय। अनुरोधका शब्द एक वर्षपछि हटाइन्छ; के स्वीकृत वा अस्वीकृत भयो र कसले गर्‍यो, रहन्छ।',
              )}
            </p>
            {rows.length === 0 ? (
              <p className="muted">{t('No requests yet.', 'अहिलेसम्म अनुरोध छैन।')}</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('When', 'कहिले')}</th>
                      <th scope="col">{t('Who', 'को')}</th>
                      <th scope="col">{t('Asked', 'अनुरोध')}</th>
                      <th scope="col">{t('Slips and decisions', 'पर्ची र निर्णय')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.id}>
                        <td>
                          {new Date(r.created_at).toLocaleString('en-GB', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                            timeZone: 'Asia/Kathmandu',
                          })}
                        </td>
                        <td>{r.user}</td>
                        <td>{r.first_message}</td>
                        <td>
                          {r.proposals.length === 0
                            ? t('Answer only', 'जवाफ मात्र')
                            : r.proposals.map(p => (
                                <div key={p.id}>
                                  {kindLabel[p.kind] ? t(...kindLabel[p.kind]) : p.action}: {t(...STATUS[p.status])}
                                  {p.decided_by && ` (${p.decided_by})`}
                                  {p.href && (
                                    <>
                                      {' '}
                                      <Link to={p.href}>{t('open', 'खोल्नुहोस्')}</Link>
                                    </>
                                  )}
                                  {p.reason && ` · ${p.reason}`}
                                </div>
                              ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </QueryState>
    </>
  );
}
