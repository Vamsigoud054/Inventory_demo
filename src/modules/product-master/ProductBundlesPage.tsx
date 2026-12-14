import React, { useMemo, useState } from 'react';
import { Edit3, Layers, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getProductStockSummary } from '../../services/inventoryEngine';
import { ProductBundle, RecordStatus } from '../../types/inventory';
import { formatCurrency, formatNumber, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

interface DraftBundleComponent {
  productId: string;
  quantity: string;
}

export const ProductBundlesPage: React.FC = () => {
  const { state, user, updateState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'product-master');
  const currency = state.organization.defaultCurrency;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBundle, setEditingBundle] = useState<ProductBundle | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductBundle | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<RecordStatus>('Active');
  const [components, setComponents] = useState<DraftBundleComponent[]>([]);

  const goodsProducts = useMemo(
    () => state.products.filter((p) => p.productType === 'Goods' && p.status === 'Active'),
    [state.products]
  );

  const calculateBundleAvailable = (bundle: ProductBundle): number => {
    if (bundle.components.length === 0) return 0;
    const capacities = bundle.components.map((comp) => {
      const prod = state.products.find((p) => p.id === comp.productId);
      if (!prod || !prod.trackInventory) return 9999;
      const avail = getProductStockSummary(state, comp.productId).availableQty;
      return Math.floor(avail / Math.max(1, comp.quantity));
    });
    return Math.max(0, Math.min(...capacities));
  };

  const openCreate = () => {
    if (goodsProducts.length === 0) {
      showToast('Add at least one active Goods product in Product Catalogue first.', 'warning');
      return;
    }
    setEditingBundle(null);
    setName('');
    setSku('');
    setSellingPrice('');
    setDescription('');
    setStatus('Active');
    setComponents([{ productId: '', quantity: '0' }]);
    setModalOpen(true);
  };

  const openEdit = (bundle: ProductBundle) => {
    setEditingBundle(bundle);
    setName(bundle.name);
    setSku(bundle.sku);
    setSellingPrice(String(bundle.sellingPrice));
    setDescription(bundle.description);
    setStatus(bundle.status);
    setComponents(bundle.components.map((c) => ({ productId: c.productId, quantity: String(c.quantity) })));
    setModalOpen(true);
  };

  const componentIndividualSum = components.reduce((sum, c) => {
    const p = state.products.find((prod) => prod.id === c.productId);
    return sum + (p?.sellingPrice ?? 0) * Math.max(0, Number(c.quantity) || 0);
  }, 0);

  const handleSave = () => {
    const validComponents = components
      .map((c) => ({ productId: c.productId, quantity: Math.max(0, Number(c.quantity) || 0) }))
      .filter((c) => c.productId && c.quantity > 0);
    if (!name.trim() || !sku.trim() || validComponents.length === 0) {
      showToast('Bundle Name, SKU, and at least one selected component with quantity > 0 are required.', 'error');
      return;
    }
    const duplicate = state.bundles.find(
      (b) => b.sku.toLowerCase() === sku.trim().toLowerCase() && b.id !== editingBundle?.id
    );
    if (duplicate) {
      showToast(`Bundle SKU "${sku}" already exists.`, 'error');
      return;
    }

    const record: ProductBundle = {
      id: editingBundle ? editingBundle.id : generateId('BND'),
      name: name.trim(),
      sku: sku.trim(),
      description: description.trim(),
      sellingPrice: Number(sellingPrice) || componentIndividualSum,
      components: validComponents,
      status,
      createdAt: editingBundle ? editingBundle.createdAt : new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      bundles: editingBundle
        ? prev.bundles.map((b) => (b.id === editingBundle.id ? record : b))
        : [record, ...prev.bundles],
    }));

    showToast(
      editingBundle ? `Bundle "${record.name}" updated.` : `Bundle "${record.name}" created.`,
      'success'
    );
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Product Bundles</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Combine multiple products into kits with real-time component-level stock calculation
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Create Bundle
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      {state.bundles.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
          <p className="text-sm font-semibold text-[#1E293B]">No product bundles created</p>
          <p className="text-xs text-[#64748B] mt-1">
            Combine complementary items into a single sellable bundle.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {state.bundles.map((bundle) => {
            const availBundles = calculateBundleAvailable(bundle);
            const individualTotal = bundle.components.reduce((sum, c) => {
              const p = state.products.find((prod) => prod.id === c.productId);
              return sum + (p?.sellingPrice ?? 0) * c.quantity;
            }, 0);

            return (
              <div
                key={bundle.id}
                className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#0D9488]" />
                      <h2 className="text-base font-semibold text-[#1E293B]">{bundle.name}</h2>
                    </div>
                    <p className="text-xs font-mono text-[#64748B] mt-0.5">{bundle.sku}</p>
                    {bundle.description && (
                      <p className="text-xs text-[#64748B] mt-2">{bundle.description}</p>
                    )}
                  </div>
                  <StatusBadge label={bundle.status} />
                </div>

                <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Component Product</th>
                        <th className="px-3 py-2 text-right">Qty / Bundle</th>
                        <th className="px-3 py-2 text-right">Component Avail.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                      {bundle.components.map((c) => {
                        const prod = state.products.find((p) => p.id === c.productId);
                        const compAvail = prod?.trackInventory
                          ? getProductStockSummary(state, c.productId).availableQty
                          : 0;
                        return (
                          <tr key={c.productId}>
                            <td className="px-3 py-2 font-medium text-[#1E293B]">
                              {prod?.name ?? 'Unknown Item'}{' '}
                              <span className="font-mono text-[#64748B]">({prod?.sku})</span>
                            </td>
                            <td className="px-3 py-2 text-right">{c.quantity}</td>
                            <td className="px-3 py-2 text-right">
                              <span
                                className={
                                  compAvail < c.quantity
                                    ? 'text-[#DC2626] font-semibold'
                                    : 'text-[#1E293B]'
                                }
                              >
                                {formatNumber(compAvail)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-5 text-xs tabular-nums">
                    <div>
                      <span className="text-[#64748B] block">Bundle Price</span>
                      <span className="font-mono font-bold text-sm text-[#1E293B]">
                        {formatCurrency(bundle.sellingPrice, currency)}
                      </span>
                      <span className="text-[11px] text-[#64748B] ml-1.5 line-through">
                        {formatCurrency(individualTotal, currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Assemblable Capacity</span>
                      <span
                        className={`font-semibold text-sm ${
                          availBundles > 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {formatNumber(availBundles)} bundles
                      </span>
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(bundle)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(bundle)}
                        className="p-1.5 rounded-md text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                        aria-label="Delete bundle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBundle ? 'Edit Product Bundle' : 'Create Product Bundle'}
        subtitle="Bundles calculate availability dynamically from component stock without creating duplicate physical stock."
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
              Save Bundle
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Bundle Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Headphone Combo"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Bundle SKU
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="BND-HP-01"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Bundle Selling Price ({currency})
              </label>
              <input
                type="number"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder={String(componentIndividualSum)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
              <p className="text-[11px] text-[#64748B] mt-1">
                Sum of components: {formatCurrency(componentIndividualSum, currency)}
              </p>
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

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1E293B]">Component Products</span>
              <button
                type="button"
                onClick={() => {
                  if (components.length < goodsProducts.length) {
                    setComponents((prev) => [...prev, { productId: '', quantity: '0' }]);
                  }
                }}
                className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
              >
                + Add Component
              </button>
            </div>
            <div className="space-y-2">
              {components.map((comp, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <AppSelect
                    value={comp.productId}
                    onChange={(val) => {
                      const next = [...components];
                      next[idx].productId = val;
                      setComponents(next);
                    }}
                    size="sm"
                    placeholder="Select product"
                    className="flex-1 min-w-0"
                    options={goodsProducts.map((gp) => ({
                      value: gp.id,
                      label: `${gp.name} (${gp.sku})`,
                    }))}
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={comp.quantity}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                        const next = [...components];
                        next[idx].quantity = clean;
                        setComponents(next);
                      }
                    }}
                    onBlur={() => {
                      if (comp.quantity === '') {
                        const next = [...components];
                        next[idx].quantity = '0';
                        setComponents(next);
                      }
                    }}
                    className="w-20 px-2.5 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => setComponents((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-[#64748B] hover:text-[#DC2626]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          updateState((prev) => ({
            ...prev,
            bundles: prev.bundles.filter((b) => b.id !== deleteTarget.id),
          }));
          showToast(`Deleted bundle "${deleteTarget.name}".`, 'info');
        }}
        title="Delete Bundle"
        message={`Delete bundle "${deleteTarget?.name}"? Component products will remain intact.`}
        confirmLabel="Delete Bundle"
      />
    </div>
  );
};
