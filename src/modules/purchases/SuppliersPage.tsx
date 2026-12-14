import React, { useState } from 'react';
import { Edit3, Eye, Plus, Truck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { RecordStatus, Supplier } from '../../types/inventory';
import { formatCurrency, formatDate, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';

export const SuppliersPage: React.FC = () => {
  const { state, user, updateState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'purchases');
  const currency = state.organization.defaultCurrency;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Supplier | null>(null);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [mappedProductIds, setMappedProductIds] = useState<string[]>([]);
  const [status, setStatus] = useState<RecordStatus>('Active');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setEmail('');
    setPhone('');
    setGstin('');
    setAddress('');
    setMappedProductIds([]);
    setStatus('Active');
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contactPerson);
    setEmail(s.email);
    setPhone(s.phone);
    setGstin(s.gstin);
    setAddress(s.address);
    setMappedProductIds(s.mappedProductIds);
    setStatus(s.status);
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!name.trim() || !contactPerson.trim()) {
      showToast('Supplier Name and Contact Person are required.', 'error');
      return;
    }
    const record: Supplier = {
      id: editing ? editing.id : generateId('SUP'),
      name: name.trim(),
      contactPerson: contactPerson.trim(),
      email: email.trim(),
      phone: phone.trim(),
      gstin: gstin.trim(),
      address: address.trim(),
      mappedProductIds,
      status,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    };
    updateState((prev) => ({
      ...prev,
      suppliers: editing
        ? prev.suppliers.map((s) => (s.id === editing.id ? record : s))
        : [record, ...prev.suppliers],
    }));
    showToast(editing ? 'Supplier updated.' : 'Supplier added.', 'success');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Suppliers</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Maintain vendor GSTIN records, product supply mapping, and purchase order history
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.suppliers.map((sup) => {
          const pos = state.purchaseOrders.filter((p) => p.supplierId === sup.id);
          const totalSpend = pos.reduce((s, p) => s + p.grandTotal, 0);

          return (
            <div
              key={sup.id}
              className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-slate-100 text-[#133A3A] flex items-center justify-center shrink-0">
                      <Truck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#1E293B] truncate">{sup.name}</h2>
                      <p className="text-xs text-[#64748B] truncate">{sup.contactPerson}</p>
                    </div>
                  </div>
                  <StatusBadge label={sup.status} />
                </div>

                <div className="mt-3 text-xs text-[#64748B] space-y-1">
                  <p className="truncate">{sup.email}</p>
                  <p>{sup.phone}</p>
                  <p className="font-mono">GSTIN: {sup.gstin || '—'}</p>
                  <p className="truncate">{sup.address}</p>
                  <p className="text-[#1E293B] font-medium pt-1">
                    Mapped SKUs: {sup.mappedProductIds.length}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                <div className="tabular-nums">
                  <span className="text-[#64748B]">{pos.length} POs · </span>
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {formatCurrency(totalSpend, currency)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistoryTarget(sup)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[#1E293B] cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    History
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(sup)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[#1E293B] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Purchase History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `${historyTarget.name} — Purchase History` : ''}
        size="lg"
      >
        {historyTarget && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="font-semibold text-[#1E293B] mb-1.5">Mapped Products</p>
              {historyTarget.mappedProductIds.length === 0 ? (
                <p className="text-[#64748B]">No products mapped to this supplier yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {historyTarget.mappedProductIds.map((pid) => {
                    const p = state.products.find((prod) => prod.id === pid);
                    return (
                      <span
                        key={pid}
                        className="px-2 py-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded font-mono"
                      >
                        {p?.sku} · {p?.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3.5 py-2.5">PO #</th>
                    <th className="px-3.5 py-2.5">Order Date</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {state.purchaseOrders.filter((p) => p.supplierId === historyTarget.id).length ===
                    0 && (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-6 text-center text-[#64748B]">
                        No purchase orders recorded for this supplier.
                      </td>
                    </tr>
                  )}
                  {state.purchaseOrders
                    .filter((p) => p.supplierId === historyTarget.id)
                    .map((po) => (
                      <tr key={po.id}>
                        <td className="px-3.5 py-2.5 font-mono font-semibold">{po.poNumber}</td>
                        <td className="px-3.5 py-2.5 text-[#64748B]">{formatDate(po.orderDate)}</td>
                        <td className="px-3.5 py-2.5">
                          <StatusBadge label={po.status} />
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-semibold">
                          {formatCurrency(po.grandTotal, currency)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Supplier Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
        size="lg"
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
              Save Supplier
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Supplier Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Contact Person *
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">GSTIN</label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RecordStatus)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#1E293B] mb-1.5">Supplier Product Mapping</p>
            <div className="border border-[#E2E8F0] rounded-md max-h-40 overflow-y-auto divide-y divide-[#E2E8F0]">
              {state.products.length === 0 ? (
                <p className="px-3 py-3 text-xs text-[#64748B]">
                  No products in catalogue yet. Add products first to map them to this supplier.
                </p>
              ) : (
                state.products.map((p) => (
                  <label
                    key={p.id}
                    className="px-3 py-2 flex items-center gap-2 text-xs cursor-pointer hover:bg-[#F8FAFC]"
                  >
                    <input
                      type="checkbox"
                      checked={mappedProductIds.includes(p.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setMappedProductIds((prev) => [...prev, p.id]);
                        } else {
                          setMappedProductIds((prev) => prev.filter((id) => id !== p.id));
                        }
                      }}
                    />
                    <span className="font-medium text-[#1E293B]">{p.name}</span>
                    <span className="font-mono text-[#64748B]">({p.sku})</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
