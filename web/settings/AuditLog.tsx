import { DateText, useApp, useData } from '../context';
import { Paged, QueryState } from '../components';

export function AuditLog() {
  const { t } = useApp();
  const query = useData<
    {
      id: string;
      action: string;
      record_id: string;
      details: Record<string, unknown>;
      user_name: string | null;
      created_at: string;
    }[]
  >('/audit');
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{t('Audit history', 'लेखापरीक्षण इतिहास')}</h2>
      </div>
      <QueryState query={query}>
        {rows => (
          <Paged rows={rows}>
            {shown => (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>{t('Who', 'को')}</th>
                      <th>Action</th>
                      <th>Record</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(row => (
                      <tr key={row.id}>
                        <td>
                          <DateText value={row.created_at} />
                        </td>
                        <td>{row.user_name ?? t('Former user', 'पूर्व प्रयोगकर्ता')}</td>
                        <td>{row.action}</td>
                        <td className="record-id">{row.record_id}</td>
                        <td>{JSON.stringify(row.details)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </QueryState>
    </section>
  );
}
