import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getWarehouseBalance, recordStockAdjustment } from '../../services/inventoryEngine';
import { AdjustmentReason, StockAdjustment } from '../../types/inventory';
import { formatDate, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

const REASONS: AdjustmentReason[] = [
  'Damaged Stock',
  'Missing Stock',
  'Physical Count Difference',
  'Expired Stock',
  'Other Adjustments',
];

export const StockAdjustmentsPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'inventory');
  const [modalOpen, setModalOpen] = useState(false);

  const trackedProducts = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  const availableWarehouses = state.warehouses;
  const visibleAdjustments = state.adjustments;

  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState(user?.assignedWarehouseId || '');
  const [adjustmentType, setAdjustmentType] = useState<'decrease' | 'increase'>('decrease');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState<AdjustmentReason>('Physical Count Difference');
  const [date, setDate] = useState(todayIsoDate());
  const [remarks, setRemarks] = useState('');

  const currentBal = getWarehouseBalance(state, productId, warehouseId);

  const handleSave = () => {
    const qty = Math.max(0, Number(quantity) || 0);
    if (qty <= 0) {
      showToast('Enter a quantity greater than zero.', 'error');
      return;
    }
    if (!remarks.trim()) {
      showToast('Audit remarks are required for stock adjustments.', 'error');
      return;
    }

    const delta = adjustmentType === 'increase' ? qty : -qty;
    const res = recordStockAdjustment(
      state,
      { date, productId, warehouseId, quantityDelta: delta, reason, remarks },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not record adjustment.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Adjustment recorded.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<StockAdjustment>[] = [
    {
      key: 'num',
      header: 'Adjustment #',
      sortValue: (a) => a.adjustmentNumber,
      render: (a) => <span className="font-mono font-semibold text-xs">{a.adjustmentNumber}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      sortValue: (a) => a.date,
      render: (a) => <span className="text-xs text-[#64748B]">{formatDate(a.date)}</span>,
    },
    {
      key: 'product',
      header: 'Product',
      render: (a) => {
        const p = state.products.find((prod) => prod.id === a.productId);
        return (
          <div>
            <p className="text-xs font-medium text-[#1E293B]">{p?.name ?? 'Unknown'}</p>
            <p className="text-[11px] font-mono text-[#64748B]">{p?.sku}</p>
          </div>
        );
      },
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (a) => (
        <span className="text-xs text-[#1E293B]">
          {state.warehouses.find((w) => w.id === a.warehouseId)?.name ?? a.warehouseId}
        </span>
      ),
    },
    {
      key: 'delta',
      header: 'Qty Adjusted',
      align: 'right',
      sortValue: (a) => a.quantityDelta,
      render: (a) => (
        <span
          className={`font-mono font-semibold text-xs ${
            a.quantityDelta > 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
          }`}
        >
          {a.quantityDelta > 0 ? `+${a.quantityDelta}` : a.quantityDelta}
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (a) => <span className="text-xs font-medium text-[#1E293B]">{a.reason}</span>,
    },
    {
      key: 'remarks',
      header: 'Audit Remarks',
      render: (a) => <span className="text-xs text-[#64748B]">{a.remarks}</span>,
    },
    {
      key: 'user',
      header: 'Adjusted By',
      render: (a) => <span className="text-xs text-[#1E293B]">{a.adjustedBy}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Adjustments</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Adjust inventory for cycle count differences, damaged goods, or expired stock with full audit history
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              if (trackedProducts.length === 0) {
                showToast('Add an inventory-tracked product in Product Catalogue first.', 'warning');
                return;
              }
              setProductId('');
              setWarehouseId(user?.assignedWarehouseId || '');
              setAdjustmentType('decrease');
              setQuantity('1');
              setDate(todayIsoDate());
              setRemarks('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Adjustment
          </button>
        )}
      </div>

      <DataTable data={visibleAdjustments} columns={columns} rowKey={(a) => a.id} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Stock Adjustment"
        subtitle="Creates an auditable adjustment entry and updates the stock ledger."
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Post Adjustment
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Product</label>
              <AppSelect
                value={productId}
                onChange={setProductId}
                size="sm"
                placeholder="Select product"
                options={trackedProducts.map((p) => ({
                  value: p.id,
                  label: `${p.name} (${p.sku})`,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Warehouse</label>
              <AppSelect
                value={warehouseId}
                onChange={setWarehouseId}
                size="sm"
                placeholder="Select warehouse"
                options={availableWarehouses.map((w) => ({ value: w.id, label: w.name }))}
              />
              <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                Current Physical:{' '}
                {productId && warehouseId ? currentBal.physicalQty : '—'} · Available:{' '}
                {productId && warehouseId ? currentBal.availableQty : '—'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Direction</label>
              <select
                value={adjustmentType}
                onChange={(e) => setAdjustmentType(e.target.value as 'decrease' | 'increase')}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                <option value="decrease">Decrease Stock (-)</option>
                <option value="increase">Increase Stock (+)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Reason *</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as AdjustmentReason)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Audit Remarks *
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Explain root cause or physical cycle count reference"
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
