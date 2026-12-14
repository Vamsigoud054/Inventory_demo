import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getWarehouseBalance, recordStockOutward } from '../../services/inventoryEngine';
import { StockOutwardRecord } from '../../types/inventory';
import { formatDate, formatNumber, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const StockOutwardPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'inventory');

  const trackedProducts = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  const availableWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );
  const visibleOutwards = state.outwards;

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState(user?.assignedWarehouseId || '');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('Internal Consumption');
  const [referenceDocument, setReferenceDocument] = useState('');
  const [outwardDate, setOutwardDate] = useState(todayIsoDate());
  const [remarks, setRemarks] = useState('');

  const currentBal = getWarehouseBalance(state, productId, warehouseId);

  const handleSave = () => {
    const res = recordStockOutward(
      state,
      {
        productId,
        warehouseId,
        quantity: Number(quantity) || 0,
        reason: reason.trim() || 'Other Outward',
        referenceDocument: referenceDocument.trim() || 'OUTWARD-REF',
        outwardDate,
        remarks: remarks.trim(),
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Failed to record stock outward.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Stock outward recorded.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<StockOutwardRecord>[] = [
    {
      key: 'num',
      header: 'Outward #',
      sortValue: (r) => r.outwardNumber,
      render: (r) => <span className="font-mono font-semibold text-xs">{r.outwardNumber}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.outwardDate,
      render: (r) => <span className="text-xs text-[#64748B]">{formatDate(r.outwardDate)}</span>,
    },
    {
      key: 'product',
      header: 'Product',
      render: (r) => {
        const p = state.products.find((prod) => prod.id === r.productId);
        return (
          <div>
            <p className="text-xs font-medium text-[#1E293B]">{p?.name}</p>
            <p className="text-[11px] font-mono text-[#64748B]">{p?.sku}</p>
          </div>
        );
      },
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (r) => (
        <span className="text-xs">
          {state.warehouses.find((w) => w.id === r.warehouseId)?.name ?? r.warehouseId}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Outward Qty',
      align: 'right',
      sortValue: (r) => r.quantity,
      render: (r) => (
        <span className="font-mono font-semibold text-xs text-[#DC2626]">
          -{formatNumber(r.quantity)}
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => <span className="text-xs font-medium text-[#1E293B]">{r.reason}</span>,
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (r) => (
        <span
          className={`text-xs ${
            r.referenceDocument.startsWith('ST-')
              ? 'font-mono font-semibold text-[#0F766E]'
              : 'text-[#64748B]'
          }`}
        >
          {r.referenceDocument}
        </span>
      ),
    },
    {
      key: 'user',
      header: 'Recorded By',
      render: (r) => <span className="text-xs">{r.recordedBy}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Outward</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Warehouse stock transfers are fetched here automatically alongside non-sales stock issues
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
              setOutwardDate(todayIsoDate());
              setQuantity('1');
              setReferenceDocument('');
              setRemarks('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Record Stock Outward
          </button>
        )}
      </div>

      <DataTable data={visibleOutwards} columns={columns} rowKey={(r) => r.id} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Stock Outward"
        size="md"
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
              Post Stock Outward
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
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
              Available Stock:{' '}
              <strong>{productId && warehouseId ? currentBal.availableQty : '—'}</strong>
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Quantity *</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Reason</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            >
              <option value="Internal Consumption">Internal Consumption</option>
              <option value="Internal IT Demo Allocation">Internal IT Demo Allocation</option>
              <option value="Warranty Replacement">Warranty Replacement</option>
              <option value="Marketing Sample">Marketing Sample</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Date</label>
            <input
              type="date"
              value={outwardDate}
              onChange={(e) => setOutwardDate(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Reference</label>
            <input
              type="text"
              value={referenceDocument}
              onChange={(e) => setReferenceDocument(e.target.value)}
              placeholder="e.g., Requisition #REQ-109"
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Remarks</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
