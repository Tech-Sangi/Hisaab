import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, UserCog } from 'lucide-react';
import { api, send } from '../api';
import { useApp, useData, refreshCompany } from '../context';
import { Button, ErrorNotice, Field, Modal, Paged, QueryState, SearchInput, Select, Success } from '../components';

type Member = { id: string; name: string; email: string; role: string; active: boolean; warehouse_id?: string | null };
const roles = ['Accountant', 'Sales', 'Warehouse', 'Viewer', 'Owner'];
// Only these are held to one warehouse; Owner and Accountant always see all of them.
const staff = ['Sales', 'Warehouse', 'Viewer'];

function MemberDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const [role, setRole] = useState(member.role);
  const refresh = () => refreshCompany(cache, me.tenant_id);
  const update = useMutation({
    mutationFn: (data: { role?: string; active?: boolean }) =>
      api<Member>(`/users/${member.id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: refresh,
  });
  const reset = useMutation({
    mutationFn: (password: string) => send(`/users/${member.id}/password`, { password }),
    onSuccess: refresh,
  });
  const current = update.data ?? member;
  return (
    <Modal title={`${t('Manage', 'व्यवस्थापन')}: ${member.name}`} onClose={onClose}>
      <div className="member-dialog">
        <p className="muted">{member.email}</p>
        <form
          onSubmit={e => {
            e.preventDefault();
            update.mutate({ role });
          }}
        >
          <Select label={t('Role', 'भूमिका')} value={role} onChange={e => setRole(e.target.value)}>
            {roles.map(r => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <Button
            className="button quiet"
            type="submit"
            disabled={role === current.role}
            busy={update.isPending && update.variables?.role !== undefined}
          >
            {t('Save role', 'भूमिका राख्नुहोस्')}
          </Button>
        </form>
        {me.warehouses.length > 1 && staff.includes(current.role) && (
          <WorksIn key={member.warehouse_id ?? ''} member={member} field />
        )}
        <h3>{t('Access', 'पहुँच')}</h3>
        <p>
          {current.active
            ? t(
                'Deactivating signs this person out everywhere and blocks sign-in. Their posted records stay unchanged.',
                'निष्क्रिय गर्दा यो व्यक्ति सबै ठाउँबाट बाहिरिन्छ र साइन इन रोकिन्छ। प्रविष्ट अभिलेख यथावत् रहन्छन्।',
              )
            : t('This account is inactive and cannot sign in.', 'यो खाता निष्क्रिय छ र साइन इन गर्न सक्दैन।')}
        </p>
        <Button
          className="button quiet"
          busy={update.isPending && update.variables?.active !== undefined}
          onClick={() => update.mutate({ active: !current.active })}
        >
          {current.active
            ? t('Deactivate account', 'खाता निष्क्रिय गर्नुहोस्')
            : t('Reactivate account', 'खाता पुनः सक्रिय गर्नुहोस्')}
        </Button>
        <ErrorNotice error={update.error} />
        {update.isSuccess && <Success>{t('Changes saved.', 'परिवर्तन राखियो।')}</Success>}
        <h3>{t('Set a temporary password', 'अस्थायी पासवर्ड राख्नुहोस्')}</h3>
        <form
          onSubmit={e => {
            e.preventDefault();
            const form = e.currentTarget;
            reset.mutate(String(new FormData(form).get('password')), { onSuccess: () => form.reset() });
          }}
        >
          <Field
            label={t('New password', 'नयाँ पासवर्ड')}
            name="password"
            type="password"
            minLength={12}
            required
            autoComplete="new-password"
            hint={t(
              'Share it in person or by phone, then ask them to change it under Settings → My account.',
              'व्यक्तिगत रूपमा वा फोनबाट दिनुहोस्, त्यसपछि सेटिङ → मेरो खातामा परिवर्तन गर्न भन्नुहोस्।',
            )}
          />
          <ErrorNotice error={reset.error} />
          {reset.isSuccess && (
            <Success>
              {t('Password set. They were signed out of all devices.', 'पासवर्ड राखियो। सबै उपकरणबाट साइन आउट गरियो।')}
            </Success>
          )}
          <Button className="button quiet" type="submit" busy={reset.isPending}>
            <KeyRound size={16} />
            {t('Set password', 'पासवर्ड राख्नुहोस्')}
          </Button>
        </form>
      </div>
    </Modal>
  );
}

/* Which warehouse a team member works in. Empty means all of them; staff with one are held to it everywhere. */
function WorksIn({ member, field }: { member: Member; field?: boolean }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const saved = member.warehouse_id ?? '';
  const [value, setValue] = useState(saved);
  const save = useMutation({
    mutationFn: (id: string) =>
      api<Member>(`/users/${member.id}`, { method: 'PATCH', body: JSON.stringify({ warehouse_id: id || null }) }),
    onSuccess: () => refreshCompany(cache, me.tenant_id),
    onError: () => setValue(saved),
  });
  const options = (
    <>
      <option value="">{t('All warehouses', 'सबै गोदाम')}</option>
      {me.warehouses.map(w => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </>
  );
  const change = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setValue(e.target.value);
    save.mutate(e.target.value);
  };
  return (
    <div className="works-in">
      {field ? (
        <Select label={t('Works in', 'काम गर्ने गोदाम')} value={value} disabled={save.isPending} onChange={change}>
          {options}
        </Select>
      ) : (
        <select
          aria-label={`${t('Works in', 'काम गर्ने गोदाम')}: ${member.name}`}
          value={value}
          disabled={save.isPending}
          onChange={change}
        >
          {options}
        </select>
      )}
      {save.error && (
        <small className="field-error" role="alert">
          {save.error instanceof Error ? save.error.message : String(save.error)}
        </small>
      )}
    </div>
  );
}

export function Team() {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const query = useData<Member[]>('/users');
  const [managing, setManaging] = useState<Member | null>(null);
  const [newRole, setNewRole] = useState(roles[0]);
  const [search, setSearch] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (data: unknown) => send<Member>('/users', data),
    onSuccess: saved => {
      setSearch('');
      if (saved?.id) setAdded(saved.id);
      refreshCompany(cache, me.tenant_id);
    },
  });
  const match = (m: Member) => `${m.name} ${m.email} ${m.role}`.toLowerCase().includes(search.trim().toLowerCase());
  return (
    <>
      <section className="panel">
        <div className="panel-heading">
          <h2>{t('Your team', 'तपाईंको टोली')}</h2>
        </div>
        <div className="table-toolbar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('Search by name, email or role', 'नाम, इमेल वा भूमिकाले खोज्नुहोस्')}
          />
        </div>
        <QueryState query={query}>
          {all => {
            const rows = all.filter(match);
            return (
              <Paged rows={rows} reveal={added ? m => m.id === added : undefined}>
                {shown => (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>{t('Name', 'नाम')}</th>
                          <th>{t('Email', 'इमेल')}</th>
                          <th>{t('Role', 'भूमिका')}</th>
                          {me.warehouses.length > 1 && <th className="works-col">{t('Works in', 'काम गर्ने गोदाम')}</th>}
                          <th>{t('Status', 'अवस्था')}</th>
                          <th>
                            <span className="sr-only">{t('Actions', 'कार्य')}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map(x => (
                          <tr key={x.id}>
                            <td>
                              {x.name}
                              {x.id === me.id ? ` (${t('You', 'तपाईं')})` : ''}
                            </td>
                            <td>{x.email}</td>
                            <td>{x.role}</td>
                            {me.warehouses.length > 1 && (
                              <td className="works-col">
                                {x.id === me.id || !staff.includes(x.role) ? (
                                  t('All warehouses', 'सबै गोदाम')
                                ) : (
                                  <WorksIn key={x.warehouse_id ?? ''} member={x} />
                                )}
                              </td>
                            )}
                            <td>{x.active ? t('Active', 'सक्रिय') : t('Inactive', 'निष्क्रिय')}</td>
                            <td>
                              {x.id !== me.id && (
                                <button
                                  className="text-button with-icon"
                                  aria-label={`${t('Manage', 'व्यवस्थापन')} ${x.name}`}
                                  onClick={() => setManaging(x)}
                                >
                                  <UserCog size={15} /> {t('Manage', 'व्यवस्थापन')}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {rows.length === 0 && (
                      <p className="table-empty">
                        {t(
                          `No team member matches “${search}”. Check the spelling or clear the search.`,
                          `“${search}” सँग मिल्ने सदस्य छैन। हिज्जे जाँच्नुहोस् वा खोज हटाउनुहोस्।`,
                        )}
                      </p>
                    )}
                  </div>
                )}
              </Paged>
            );
          }}
        </QueryState>
        {managing && <MemberDialog key={managing.id} member={managing} onClose={() => setManaging(null)} />}
      </section>
      <section className="panel form-panel">
        <h2>{t('Add a team member', 'टोली सदस्य थप्नुहोस्')}</h2>
        <form
          onSubmit={e => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            create.mutate({ ...data, warehouse_id: (staff.includes(newRole) && data.warehouse_id) || null });
          }}
        >
          <div className="form-grid">
            <Field label={t('Full name', 'पूरा नाम')} name="name" required minLength={2} />
            <Field label={t('Email address', 'इमेल ठेगाना')} name="email" type="email" required />
            <Select label={t('Role', 'भूमिका')} name="role" value={newRole} onChange={e => setNewRole(e.target.value)}>
              {roles.map(role => (
                <option key={role}>{role}</option>
              ))}
            </Select>
            {me.warehouses.length > 1 && staff.includes(newRole) && (
              <Select label={t('Works in', 'काम गर्ने गोदाम')} name="warehouse_id" defaultValue="">
                <option value="">{t('All warehouses', 'सबै गोदाम')}</option>
                {me.warehouses.map(w => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            )}
            <Field
              label={t('Initial password', 'सुरुको पासवर्ड')}
              name="password"
              type="password"
              minLength={12}
              required
              autoComplete="new-password"
              hint={t('Share securely; use at least 12 characters.', 'सुरक्षित रूपमा दिनुहोस्; कम्तीमा १२ अक्षर।')}
            />
          </div>
          <p className="muted">
            {t(
              'Accountants manage books; Sales manage customer transactions; Warehouse staff manage stock without cost reports; Viewers can read financial reports.',
              'लेखापालले लेखा, बिक्रीले ग्राहक कारोबार र गोदामले लागत प्रतिवेदनबिना मौज्दात हेर्छन्। दर्शकले प्रतिवेदन पढ्न सक्छन्।',
            )}
          </p>
          <ErrorNotice error={create.error} />
          {create.isSuccess && <Success>{t('Team member added.', 'सदस्य थपियो।')}</Success>}
          <Button type="submit" busy={create.isPending}>
            <Plus size={16} />
            {t('Add member', 'सदस्य थप्नुहोस्')}
          </Button>
        </form>
      </section>
    </>
  );
}
