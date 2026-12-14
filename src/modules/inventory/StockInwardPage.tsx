import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { recordStockInward } from '../../services/inventoryEngine';
import { StockInwardRecord } from '../../types/inventory';
import { formatCurrency, formatDate, formatNumber, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const StockInwardPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'inventory');
  const currency = state.organization.defaultCurrency;

  const trackedProducts = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  const availableWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );
  const visibleInwards = state.inwards;

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState(user?.assignedWarehouseId || '');
  const [quantity, setQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState('0');
  const [batchNumber, setBatchNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [receivedDate, setReceivedDate] = useState(todayIsoDate());
  const [referenceDocument, setReferenceDocument] = useState('');
  const [remarks, setRemarks] = useState('');

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const prod = state.products.find((p) => p.id === nextId);
    setUnitCost(prod ? String(prod.costPrice) : '0');
  };

  const handleSave = () => {
    const res = recordStockInward(
      state,
      {
        productId,
        warehouseId,
        quantity: Number(quantity) || 0,
        unitCost: Number(unitCost) || 0,
        batchNumber: batchNumber.trim() || undefined,
        serialNumber: serialNumber.trim() || undefined,
        receivedDate,
        referenceDocument: referenceDocument.trim() || 'DIRECT-INWARD',
        remarks: remarks.trim(),
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Failed to record stock inward.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Stock inward recorded.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<StockInwardRecord>[] = [
    {
      key: 'num',
      header: 'Inward #',
      sortValue: (r) => r.inwardNumber,
      render: (r) => <span className="font-mono font-semibold text-xs">{r.inwardNumber}</span>,
    },
    {
      key: 'date',
      header: 'Received Date',
      sortValue: (r) => r.receivedDate,
      render: (r) => <span className="text-xs text-[#64748B]">{formatDate(r.receivedDate)}</span>,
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
      header: 'Received Qty',
      align: 'right',
      sortValue: (r) => r.quantity,
      render: (r) => (
        <span className="font-mono font-semibold text-xs text-[#16A34A]">
          +{formatNumber(r.quantity)}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Unit Cost',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs">{formatCurrency(r.unitCost, currency)}</span>
      ),
    },
    {
      key: 'batch',
      header: 'Batch / Serial',
      render: (r) => (
        <span className="font-mono text-xs text-[#64748B]">
          {[r.batchNumber, r.serialNumber].filter(Boolean).join(' · ') || '—'}
        </span>
      ),
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (r) => (
        <span
          className={`text-xs ${
            r.referenceDocument.startsWith('GRN-')
              ? 'font-mono font-semibold text-[#0F766E]'
              : 'text-[#1E293B]'
          }`}
        >
          {r.referenceDocument}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Inward</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Accepted GRN stock is fetched here automatically alongside direct stock inward receipts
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
              handleProductChange('');
              setWarehouseId(user?.assignedWarehouseId || '');
              setReceivedDate(todayIsoDate());
              setQuantity('10');
              setBatchNumber('');
              setSerialNumber('');
              setReferenceDocument('');
              setRemarks('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Record Stock Inward
          </button>
        )}
      </div>

      <DataTable data={visibleInwards} columns={columns} rowKey={(r) => r.id} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Stock Inward"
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
              Save Stock Inward
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Product</label>
            <AppSelect
              value={productId}
              onChange={handleProductChange}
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
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Received Date
            </label>
            <input
              type="date"
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Received Quantity *
            </label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Unit Cost ({currency})
            </label>
            <input
              type="number"
              min="0"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Batch Number</label>
            <input
              type="text"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Serial Number
            </label>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Reference Document
            </label>
            <input
              type="text"
              value={referenceDocument}
              onChange={(e) => setReferenceDocument(e.target.value)}
              placeholder="e.g., Delivery Challan #4412"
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
