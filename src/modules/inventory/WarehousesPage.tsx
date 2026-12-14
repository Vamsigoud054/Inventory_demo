import React, { useState } from 'react';
import { Building, Edit3, Eye, Plus, Power, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { RecordStatus, Warehouse } from '../../types/inventory';
import { formatCurrency, formatNumber, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';

export const WarehousesPage: React.FC = () => {
  const { state, user, updateState, showToast } = useApp();
  const currency = state.organization.defaultCurrency;
  const canManageWarehouses = canMutateModule(user, 'inventory');
  const visibleWarehouses = state.warehouses;

  const [formOpen, setFormOpen] = useState(false);
  const [editingWh, setEditingWh] = useState<Warehouse | null>(null);
  const [viewingWh, setViewingWh] = useState<Warehouse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Warehouse | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<RecordStatus>('Active');

  const getWarehouseStats = (warehouseId: string) => {
    const balances = state.stockBalances.filter((b) => b.warehouseId === warehouseId);
    let totalUnits = 0;
    let totalValue = 0;
    let skuCount = 0;
    for (const b of balances) {
      if (b.physicalQty > 0) skuCount++;
      const prod = state.products.find((p) => p.id === b.productId);
      totalUnits += b.physicalQty;
      totalValue += b.physicalQty * (prod?.costPrice ?? 0);
    }
    return { totalUnits, totalValue, skuCount, balances };
  };

  const openCreate = () => {
    setEditingWh(null);
    setName('');
    setCode('');
    setCity('');
    setAddress('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setStatus('Active');
    setFormOpen(true);
  };

  const openEdit = (wh: Warehouse) => {
    setEditingWh(wh);
    setName(wh.name);
    setCode(wh.code);
    setCity(wh.city);
    setAddress(wh.address);
    setContactPerson(wh.contactPerson);
    setPhone(wh.phone);
    setEmail(wh.email);
    setStatus(wh.status);
    setFormOpen(true);
  };

  const handleSave = () => {
    if (!name.trim() || !code.trim()) {
      showToast('Warehouse Name and Code are required.', 'error');
      return;
    }
    const dup = state.warehouses.find(
      (w) => w.code.toLowerCase() === code.trim().toLowerCase() && w.id !== editingWh?.id
    );
    if (dup) {
      showToast(`Warehouse code "${code}" already exists.`, 'error');
      return;
    }

    const record: Warehouse = {
      id: editingWh ? editingWh.id : generateId('WH'),
      name: name.trim(),
      code: code.trim().toUpperCase(),
      city: city.trim(),
      address: address.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      isDefault: editingWh ? editingWh.isDefault : false,
      status,
      createdAt: editingWh ? editingWh.createdAt : new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      warehouses: editingWh
        ? prev.warehouses.map((w) => (w.id === editingWh.id ? record : w))
        : [...prev.warehouses, record],
    }));

    showToast(
      editingWh ? `Warehouse "${record.name}" updated.` : `Warehouse "${record.name}" created.`,
      'success'
    );
    setFormOpen(false);
  };

  const toggleStatus = (wh: Warehouse) => {
    const nextStatus: RecordStatus = wh.status === 'Active' ? 'Inactive' : 'Active';
    updateState((prev) => ({
      ...prev,
      warehouses: prev.warehouses.map((w) =>
        w.id === wh.id ? { ...w, status: nextStatus } : w
      ),
    }));
    showToast(`${wh.name} marked ${nextStatus}.`, 'info');
  };

  const handleDeleteWarehouse = (wh: Warehouse) => {
    if (wh.isDefault) {
      showToast('Primary hub warehouse cannot be deleted.', 'warning');
      return;
    }
    const stats = getWarehouseStats(wh.id);
    const hasStock = stats.balances.some(
      (b) => b.physicalQty > 0 || b.reservedQty > 0 || b.inTransitQty > 0
    );
    if (hasStock) {
      showToast(
        `Cannot delete "${wh.name}" because it still holds stock balances. Transfer or adjust stock out first.`,
        'error'
      );
      return;
    }
    const hasRefs =
      state.transfers.some(
        (t) => t.sourceWarehouseId === wh.id || t.destinationWarehouseId === wh.id
      ) ||
      state.purchaseOrders.some((po) => po.lines.some((l) => l.warehouseId === wh.id)) ||
      state.salesOrders.some((so) => so.lines.some((l) => l.warehouseId === wh.id)) ||
      state.stockLedger.some((l) => l.warehouseId === wh.id);
    if (hasRefs) {
      showToast(
        `Cannot delete "${wh.name}" because it has linked transactions. Deactivate it instead.`,
        'error'
      );
      return;
    }
    updateState((prev) => ({
      ...prev,
      warehouses: prev.warehouses.filter((w) => w.id !== wh.id),
      stockBalances: prev.stockBalances.filter((b) => b.warehouseId !== wh.id),
    }));
    showToast(`Warehouse "${wh.name}" deleted.`, 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Warehouse Management</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage multiple fulfillment centers, contact managers, and stock valuations
          </p>
        </div>
        {canManageWarehouses && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add Warehouse
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleWarehouses.map((wh) => {
          const stats = getWarehouseStats(wh.id);
          return (
            <div
              key={wh.id}
              className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-[#133A3A] text-white flex items-center justify-center shrink-0">
                      <Building className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#1E293B] truncate">
                        {wh.name}
                      </h2>
                      <p className="text-xs font-mono text-[#64748B]">
                        {wh.code} {wh.isDefault ? '· Primary Hub' : ''}
                      </p>
                    </div>
                  </div>
                  <StatusBadge label={wh.status} />
                </div>

                <div className="mt-3 text-xs text-[#64748B] space-y-1">
                  <p>{wh.address}</p>
                  <p>
                    Contact: <span className="text-[#1E293B] font-medium">{wh.contactPerson}</span> ·{' '}
                    {wh.phone}
                  </p>
                  <p className="truncate">{wh.email}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-center tabular-nums">
                <div>
                  <span className="block text-[11px] text-[#64748B]">SKUs</span>
                  <span className="text-sm font-bold text-[#1E293B]">{stats.skuCount}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#64748B]">Total Units</span>
                  <span className="text-sm font-bold text-[#1E293B]">
                    {formatNumber(stats.totalUnits)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#64748B]">Stock Value</span>
                  <span className="text-xs font-mono font-bold text-[#16A34A]">
                    {formatCurrency(stats.totalValue, currency)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setViewingWh(wh)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded hover:bg-slate-100 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View
                </button>
                {canManageWarehouses && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(wh)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded hover:bg-slate-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStatus(wh)}
                      title={wh.status === 'Active' ? 'Deactivate' : 'Activate'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded hover:text-[#1E293B] cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      {wh.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                    {!wh.isDefault && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(wh)}
                        title="Delete warehouse"
                        aria-label={`Delete ${wh.name}`}
                        className="p-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* View Warehouse Stock Breakdown */}
      <Modal
        open={Boolean(viewingWh)}
        onClose={() => setViewingWh(null)}
        title={viewingWh ? `${viewingWh.name} (${viewingWh.code})` : ''}
        subtitle={viewingWh ? `${viewingWh.address} · Manager: ${viewingWh.contactPerson}` : ''}
        size="lg"
      >
        {viewingWh && (
          <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="px-3.5 py-2.5">Product</th>
                  <th className="px-3.5 py-2.5">SKU</th>
                  <th className="px-3.5 py-2.5 text-right">Physical</th>
                  <th className="px-3.5 py-2.5 text-right">Reserved</th>
                  <th className="px-3.5 py-2.5 text-right">Available</th>
                  <th className="px-3.5 py-2.5 text-right">Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                {getWarehouseStats(viewingWh.id).balances.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3.5 py-6 text-center text-[#64748B]">
                      No stock balances recorded in this warehouse yet.
                    </td>
                  </tr>
                )}
                {getWarehouseStats(viewingWh.id).balances.map((b) => {
                  const prod = state.products.find((p) => p.id === b.productId);
                  const avail = Math.max(0, b.physicalQty - b.reservedQty);
                  return (
                    <tr key={b.id}>
                      <td className="px-3.5 py-2.5 font-medium text-[#1E293B]">
                        {prod?.name ?? 'Item'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#64748B]">{prod?.sku}</td>
                      <td className="px-3.5 py-2.5 text-right">{b.physicalQty}</td>
                      <td className="px-3.5 py-2.5 text-right text-[#F59E0B]">{b.reservedQty}</td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-[#16A34A]">
                        {avail}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono">
                        {formatCurrency(b.physicalQty * (prod?.costPrice ?? 0), currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* Create / Edit Warehouse Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingWh ? 'Edit Warehouse' : 'Create Warehouse'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Save Warehouse
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Warehouse Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Chennai South Hub"
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Warehouse Code *
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="WH-CHN-04"
              className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">City</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Contact Person
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Phone Number</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as RecordStatus)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDeleteWarehouse(deleteTarget)}
        title="Delete Warehouse"
        message={`Delete warehouse "${deleteTarget?.name}" (${deleteTarget?.code})? Warehouses with existing stock or historical transactions must be deactivated instead.`}
        confirmLabel="Delete Warehouse"
      />
    </div>
  );
};
