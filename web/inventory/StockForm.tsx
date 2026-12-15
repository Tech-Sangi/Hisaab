import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { send, type Warehouse } from '../api';
import { useApp, useData, refreshCompany } from '../context';
import { Button, ErrorNotice, Field, Modal, Select } from '../components';

export type StockLine = {
  product_id: string;
  name: string;
  unit: string;
  warehouse_id: string;
  quantity: string;
  average_cost?: string;
};
type Reason = 'opening' | 'supplier' | 'count';
/** Add or correct stock for one product: stock already on hand, a supplier delivery, or a count correction. */
export function StockForm({ row, onClose }: { row: StockLine; onClose: () => void }) {
  const { t, me, warehouse: viewing } = useApp();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const warehouses = useData<Warehouse[]>('/warehouses');
  const full = ['Owner', 'Accountant'].includes(me.role);
  const [reason, setReason] = useState<Reason>(full && Number(row.quantity) <= 0 ? 'opening' : 'supplier');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('increase');
  const [warehouseId, setWarehouseId] = useState(
    me.warehouse_id || row.warehouse_id || viewing || (me.warehouses.length === 1 ? me.warehouses[0].id : ''),
  );
  const wid = warehouseId;
  const needsCost = reason === 'opening' || (reason === 'count' && direction === 'increase');
  const save = useMutation({
    mutationFn: async ({ quantity, cost }: { quantity: string; cost: string }) => {
      const kind = reason === 'opening' ? 'opening_stock' : 'stock_adjustment';
      const doc = await send<{ id: string }>('/documents', {
        kind,
        date: me.today,
        warehouse_id: wid,
        ...(kind === 'stock_adjustment' ? { adjustment: direction } : {}),
        notes: reason === 'count' ? 'Stock count correction' : '',
        lines: [{ product_id: row.product_id, quantity, unit_price: needsCost ? cost : '0' }],
      });
      await send(`/documents/${doc.id}/post`, undefined, { 'Idempotency-Key': crypto.randomUUID() });
    },
    onSuccess: () => {
      refreshCompany(cache, me.tenant_id);
      onClose();
    },
  });
  const options: [Reason, string, string][] = [
    ...(full
      ? ([
          [
            'opening',
            t('Stock I already have', 'पहिलेदेखि भएको मौज्दात'),
            t(
              'What is on the shelf now. Use this when you start using Hisaab.',
              'अहिले भएको मौज्दात। सुरुमा प्रयोग गर्नुहोस्।',
            ),
          ],
        ] as [Reason, string, string][])
      : []),
    [
      'supplier',
      t('Bought from a supplier', 'आपूर्तिकर्ताबाट किनेको'),
      t('Records a goods receipt, so the supplier bill can be matched later.', 'सामान प्राप्ति बनाउँछ, पछि बिलसँग मिलाउन।'),
    ],
    [
      'count',
      t('Correct after a stock count', 'गन्तीपछि सुधार'),
      t('Damaged, lost or found stock.', 'बिग्रेको, हराएको वा भेटिएको मौज्दात।'),
    ],
  ];
  return (
    <Modal title={`${t('Add stock', 'मौज्दात थप्नुहोस्')}: ${row.name}`} onClose={onClose}>
      <fieldset className="choice-list">
        <legend>{t('Where is this stock from?', 'यो मौज्दात कहाँबाट?')}</legend>
        {options.map(([value, label, hint]) => (
          <label key={value} className={`choice ${reason === value ? 'selected' : ''}`}>
            <input
              type="radio"
              name="reason"
              value={value}
              checked={reason === value}
              onChange={() => setReason(value)}
            />
            <span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {reason === 'supplier' ? (
        <div className="form-actions">
          <button className="button quiet" type="button" onClick={onClose}>
            {t('Cancel', 'रद्द')}
          </button>
          <button
            className="button"
            type="button"
            onClick={() => navigate(`/new/goods_receipt?product=${row.product_id}${wid ? `&warehouse=${wid}` : ''}`)}
          >
            {t('Open goods receipt', 'सामान प्राप्ति खोल्नुहोस्')}
          </button>
        </div>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            save.mutate({ quantity: String(d.get('quantity')), cost: String(d.get('cost') || '0') });
          }}
        >
          {reason === 'count' && (
            <div className="segmented" role="radiogroup" aria-label={t('Change', 'परिवर्तन')}>
              <label className={direction === 'increase' ? 'selected' : ''}>
                <input
                  type="radio"
                  name="direction"
                  checked={direction === 'increase'}
                  onChange={() => setDirection('increase')}
                />
                {t('Add (found or extra)', 'थप्ने')}
              </label>
              <label className={direction === 'decrease' ? 'selected' : ''}>
                <input
                  type="radio"
                  name="direction"
                  checked={direction === 'decrease'}
                  onChange={() => setDirection('decrease')}
                />
                {t('Remove (damaged or lost)', 'घटाउने')}
              </label>
            </div>
          )}
          <div className="form-grid">
            <Select
              label={t('Warehouse', 'गोदाम')}
              value={wid}
              disabled={!!me.warehouse_id}
              onChange={e => setWarehouseId(e.target.value)}
              required
            >
              <option value="">{t('Choose a warehouse', 'गोदाम छान्नुहोस्')}</option>
              {warehouses.data?.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
            <Field
              label={`${t('Quantity', 'परिमाण')} (${row.unit})`}
              name="quantity"
              type="number"
              min="0.0001"
              step="any"
              required
              autoFocus
              inputMode="decimal"
              max={
                reason === 'count' && direction === 'decrease' && row.warehouse_id === wid ? row.quantity : undefined
              }
            />
            {needsCost && (
              <Field
                label={t('Cost per unit (NPR)', 'प्रति एकाइ लागत (रु.)')}
                name="cost"
                type="number"
                min="0.01"
                step="any"
                required
                inputMode="decimal"
                defaultValue={Number(row.average_cost) > 0 ? row.average_cost : ''}
                hint={t(
                  'What you paid for one unit. Used to value stock and work out profit.',
                  'एक एकाइको खरिद मूल्य। मौज्दात र नाफा हिसाबका लागि।',
                )}
              />
            )}
          </div>
          <ErrorNotice error={save.error} />
          <div className="form-actions">
            <button className="button quiet" type="button" onClick={onClose}>
              {t('Cancel', 'रद्द')}
            </button>
            <Button type="submit" busy={save.isPending}>
              {reason === 'count' && direction === 'decrease'
                ? t('Remove stock', 'मौज्दात घटाउनुहोस्')
                : t('Add stock', 'मौज्दात थप्नुहोस्')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
