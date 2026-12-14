import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getWarehouseBalance, recordPurchaseReturn } from '../../services/inventoryEngine';
import { PurchaseReturn } from '../../types/inventory';
import { formatCurrency, formatDate, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const PurchaseReturnsPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'purchases');
  const currency = state.organization.defaultCurrency;

  const trackedGoods = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  const scopedWarehouseId = user?.assignedWarehouseId;
  const availableWarehouses = useMemo(
    () =>
      scopedWarehouseId
        ? state.warehouses.filter((w) => w.id === scopedWarehouseId)
        : state.warehouses,
    [state.warehouses, scopedWarehouseId]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseOrderId, setPurchaseOrderId] = useState('');
  const [returnDate, setReturnDate] = useState(todayIsoDate());
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState(scopedWarehouseId || '');
  const [returnedQty, setReturnedQty] = useState('1');
  const [reason, setReason] = useState('Defective / Incorrect Item');
  const [notes, setNotes] = useState('');

  const effectiveWarehouseId = scopedWarehouseId || warehouseId;
  const avail = getWarehouseBalance(state, productId, effectiveWarehouseId).availableQty;

  const handleSave = () => {
    const prod = state.products.find((p) => p.id === productId);
    const qty = Math.max(0, Number(returnedQty) || 0);
    if (!supplierId) {
      showToast('Select a supplier.', 'error');
      return;
    }
    if (!prod || !effectiveWarehouseId || qty <= 0) {
      showToast('Select a product, warehouse, and enter quantity > 0.', 'error');
      return;
    }

    const res = recordPurchaseReturn(
      state,
      {
        supplierId,
        purchaseOrderId: purchaseOrderId || undefined,
        returnDate,
        notes,
        lines: [
          {
            productId,
            warehouseId: effectiveWarehouseId,
            returnedQty: qty,
            unitCost: prod.costPrice,
            reason,
          },
        ],
      },
      user?.name ?? 'Demo User'
    );

    if (!res.ok) {
      showToast(res.error || 'Purchase return failed.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Purchase return recorded.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<PurchaseReturn>[] = [
    {
      key: 'num',
      header: 'Return #',
      render: (r) => <span className="font-mono font-semibold text-xs">{r.returnNumber}</span>,
    },
    {
      key: 'supplier',
      header: 'Supplier',
      render: (r) => (
        <span className="text-xs font-medium">
          {state.suppliers.find((s) => s.id === r.supplierId)?.name ?? 'Supplier'}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Return Date',
      render: (r) => <span className="text-xs text-[#64748B]">{formatDate(r.returnDate)}</span>,
    },
    {
      key: 'items',
      header: 'Returned Items',
      render: (r) => (
        <div className="text-xs space-y-0.5">
          {r.lines.map((l, idx) => {
            const p = state.products.find((prod) => prod.id === l.productId);
            return (
              <div key={idx}>
                {p?.sku}: {l.returnedQty} ({l.reason})
              </div>
            );
          })}
        </div>
      ),
    },
    {
      key: 'val',
      header: 'Return Value',
      align: 'right',
      render: (r) => {
        const val = r.lines.reduce((s, l) => s + l.returnedQty * l.unitCost, 0);
        return <span className="font-mono text-xs">{formatCurrency(val, currency)}</span>;
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Purchase Returns</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Return defective or incorrect vendor shipments and deduct from warehouse inventory
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              if (trackedGoods.length === 0) {
                showToast('Add an inventory-tracked product in Product Catalogue first.', 'warning');
                return;
              }
              setSupplierId('');
              setPurchaseOrderId('');
              setProductId('');
              setWarehouseId(scopedWarehouseId || '');
              setReturnDate(todayIsoDate());
              setReturnedQty('1');
              setNotes('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Purchase Return
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      <DataTable
        data={state.purchaseReturns}
        columns={columns}
        rowKey={(r) => r.id}
        emptyTitle="No purchase returns recorded"
        emptyDescription="Return damaged or incorrect goods to suppliers from here."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Purchase Return"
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
              Post Purchase Return
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Supplier</label>
            <AppSelect
              value={supplierId}
              onChange={setSupplierId}
              size="sm"
              placeholder="Select supplier"
              options={state.suppliers.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Linked PO (Optional)
            </label>
            <AppSelect
              value={purchaseOrderId}
              onChange={setPurchaseOrderId}
              size="sm"
              options={[
                { value: '', label: 'None' },
                ...state.purchaseOrders.map((po) => ({ value: po.id, label: po.poNumber })),
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Product</label>
            <AppSelect
              value={productId}
              onChange={setProductId}
              size="sm"
              placeholder="Select product"
              options={trackedGoods.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.sku})`,
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Warehouse</label>
            <AppSelect
              value={effectiveWarehouseId}
              disabled={Boolean(scopedWarehouseId)}
              onChange={setWarehouseId}
              size="sm"
              placeholder="Select warehouse"
              options={availableWarehouses.map((w) => ({ value: w.id, label: w.name }))}
            />
            <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
              Available: {productId && effectiveWarehouseId ? avail : '—'}
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Return Quantity
            </label>
            <input
              type="number"
              min="1"
              value={returnedQty}
              onChange={(e) => setReturnedQty(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Return Date</label>
            <input
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Reason</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
