import React, { useState } from 'react';
import { Grid, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getProductStockSummary, saveProduct } from '../../services/inventoryEngine';
import { ProductGroup, ProductGroupAttribute, ProductVariantSpec } from '../../types/inventory';
import { formatCurrency, formatNumber, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const ProductGroupsPage: React.FC = () => {
  const { state, user, updateState, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'product-master');
  const currency = state.organization.defaultCurrency;

  const [modalOpen, setModalOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [baseSku, setBaseSku] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [unit, setUnit] = useState('');
  const [basePrice, setBasePrice] = useState('4500');
  const [baseCost, setBaseCost] = useState('2900');
  const [description, setDescription] = useState('');
  const [attrName, setAttrName] = useState('Color');
  const [attrValuesText, setAttrValuesText] = useState('Black, White, Blue');
  const [attributes, setAttributes] = useState<ProductGroupAttribute[]>([
    { name: 'Color', values: ['Black', 'White', 'Blue'] },
  ]);

  const [variantsDraft, setVariantsDraft] = useState<
    { label: string; sku: string; barcode: string; sellingPrice: number; costPrice: number; attributes: Record<string, string> }[]
  >([]);

  const generateCombinations = (attrs: ProductGroupAttribute[]) => {
    const valid = attrs.filter((a) => a.name.trim() && a.values.length > 0);
    if (valid.length === 0) {
      setVariantsDraft([]);
      return;
    }

    let combos: Record<string, string>[] = [{}];
    for (const attr of valid) {
      const next: Record<string, string>[] = [];
      for (const existing of combos) {
        for (const val of attr.values) {
          next.push({ ...existing, [attr.name]: val });
        }
      }
      combos = next;
    }

    const prefix = (baseSku || groupName.slice(0, 4) || 'GRP').toUpperCase().replace(/\s+/g, '-');
    const sp = Number(basePrice) || 0;
    const cp = Number(baseCost) || 0;

    setVariantsDraft(
      combos.map((combo, idx) => {
        const label = Object.values(combo).join(' / ');
        const suffix = Object.values(combo)
          .map((v) => v.slice(0, 3).toUpperCase())
          .join('-');
        return {
          label,
          sku: `${prefix}-${suffix}-${idx + 1}`,
          barcode: `8901425${String(200000 + idx)}`,
          sellingPrice: sp,
          costPrice: cp,
          attributes: combo,
        };
      })
    );
  };

  const handleAddAttribute = () => {
    const vals = attrValuesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!attrName.trim() || vals.length === 0) return;
    const next = [...attributes.filter((a) => a.name !== attrName.trim()), { name: attrName.trim(), values: vals }];
    setAttributes(next);
    setAttrName('');
    setAttrValuesText('');
    generateCombinations(next);
  };

  const handleAddNewCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      showToast('Enter a category name.', 'error');
      return;
    }
    const existing = state.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategory(existing.name);
      setAddingCategory(false);
      setNewCategoryName('');
      return;
    }
    updateState((prev) => ({
      ...prev,
      categories: [...prev.categories, { id: generateId('CAT'), name: trimmed, status: 'Active' }],
    }));
    setCategory(trimmed);
    setAddingCategory(false);
    setNewCategoryName('');
    showToast(`Category "${trimmed}" added.`, 'success');
  };

  const handleAddNewBrand = () => {
    const trimmed = newBrandName.trim();
    if (!trimmed) {
      showToast('Enter a brand name.', 'error');
      return;
    }
    const existing = state.brands.find((b) => b.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setBrand(existing.name);
      setAddingBrand(false);
      setNewBrandName('');
      return;
    }
    updateState((prev) => ({
      ...prev,
      brands: [...prev.brands, { id: generateId('BRD'), name: trimmed, status: 'Active' }],
    }));
    setBrand(trimmed);
    setAddingBrand(false);
    setNewBrandName('');
    showToast(`Brand "${trimmed}" added.`, 'success');
  };

  const handleSaveGroup = () => {
    if (!groupName.trim() || variantsDraft.length === 0) {
      showToast('Enter Group Name and generate at least one variant.', 'error');
      return;
    }

    let workingState = state;
    const createdVariants: ProductVariantSpec[] = [];
    const groupId = generateId('GRP');

    for (const v of variantsDraft) {
      const res = saveProduct(
        workingState,
        {
          name: `${groupName.trim()} - ${v.label}`,
          sku: v.sku,
          barcode: v.barcode,
          productType: 'Goods',
          category,
          brand,
          manufacturer: manufacturer.trim() || undefined,
          unit: unit || 'pcs',
          description: description || `${groupName} (${v.label})`,
          sellingPrice: v.sellingPrice,
          salesCurrency: currency,
          salesAccount: 'Sales',
          salesDescription: '',
          costPrice: v.costPrice,
          purchaseCurrency: currency,
          purchaseAccount: 'Cost of Goods Sold',
          purchaseDescription: '',
          trackInventory: true,
          inventoryAccount: 'Inventory Asset',
          reorderPoint: 10,
          openingStockQty: 0,
          openingStockRate: 0,
          openingStockValue: 0,
          groupId,
          status: 'Active',
        },
        user?.name ?? 'Demo User'
      );

      if (!res.ok) {
        showToast(res.error || `Failed to create variant ${v.sku}`, 'error');
        return;
      }
      workingState = res.state.state;
      createdVariants.push({
        id: generateId('VAR'),
        productId: res.state.product.id,
        combinationLabel: v.label,
        sku: v.sku,
        barcode: v.barcode,
        sellingPrice: v.sellingPrice,
        costPrice: v.costPrice,
        attributes: v.attributes,
      });
    }

    const newGroup: ProductGroup = {
      id: groupId,
      name: groupName.trim(),
      category,
      brand,
      manufacturer: manufacturer.trim() || undefined,
      unit,
      description,
      attributes,
      variants: createdVariants,
      status: 'Active',
      createdAt: new Date().toISOString(),
    };

    setAppState({
      ...workingState,
      productGroups: [newGroup, ...workingState.productGroups],
    });
    showToast(
      `Created product group "${newGroup.name}" with ${createdVariants.length} tracked variants.`,
      'success'
    );
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Product Groups &amp; Variants</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Group variant SKUs by attributes (color, size, capacity) with independent inventory tracking per variant
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              setGroupName('');
              setBaseSku('WH-PRO');
              setManufacturer('');
              setAttributes([{ name: 'Color', values: ['Black', 'White', 'Blue'] }]);
              generateCombinations([{ name: 'Color', values: ['Black', 'White', 'Blue'] }]);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Product Group
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      {state.productGroups.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
          <p className="text-sm font-semibold text-[#1E293B]">No product groups created</p>
          <p className="text-xs text-[#64748B] mt-1">
            Create a product group to generate attribute variants like size or color.
          </p>
        </div>
      ) : (
      <div className="space-y-4">
        {state.productGroups.map((group) => (
          <div key={group.id} className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Grid className="w-4 h-4 text-[#0D9488]" />
                  <h2 className="text-base font-semibold text-[#1E293B]">{group.name}</h2>
                  <StatusBadge label={group.status} />
                </div>
                <p className="text-xs text-[#64748B] mt-1">
                  {group.category} · {group.brand}
                  {group.manufacturer ? ` · Mfg: ${group.manufacturer}` : ''} · Attributes:{' '}
                  {group.attributes.map((a) => `${a.name} (${a.values.join(', ')})`).join(' · ')}
                </p>
              </div>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {group.variants.length} Variant(s)
              </span>
            </div>

            <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3.5 py-2.5">Variant</th>
                    <th className="px-3.5 py-2.5">SKU</th>
                    <th className="px-3.5 py-2.5">Barcode</th>
                    <th className="px-3.5 py-2.5 text-right">Selling Price</th>
                    <th className="px-3.5 py-2.5 text-right">Cost Price</th>
                    <th className="px-3.5 py-2.5 text-right">Available Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {group.variants.map((v) => {
                    const summary = getProductStockSummary(state, v.productId);
                    return (
                      <tr key={v.id}>
                        <td className="px-3.5 py-2.5 font-medium text-[#1E293B]">
                          {v.combinationLabel}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[#1E293B]">{v.sku}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[#64748B]">{v.barcode}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono">
                          {formatCurrency(v.sellingPrice, currency)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-[#64748B]">
                          {formatCurrency(v.costPrice, currency)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-[#16A34A]">
                          {formatNumber(summary.availableQty)} {group.unit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Product Group & Variants"
        subtitle="Each generated variant creates an independently tracked item in the Product Catalogue."
        size="xl"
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
              onClick={handleSaveGroup}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Create Group &amp; Variants
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Group Name</label>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g., Wireless Headphones Series 2"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">SKU Prefix</label>
              <input
                type="text"
                value={baseSku}
                onChange={(e) => setBaseSku(e.target.value)}
                placeholder="NS-WH2"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Category</label>
              {addingCategory ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewCategory();
                      } else if (e.key === 'Escape') {
                        setAddingCategory(false);
                        setNewCategoryName('');
                      }
                    }}
                    placeholder="New category"
                    className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-white border border-[#0D9488] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewCategory}
                    className="px-2 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCategory(false);
                      setNewCategoryName('');
                    }}
                    className="p-2 text-[#64748B] border border-[#E2E8F0] rounded-md cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <AppSelect
                  value={category}
                  onChange={setCategory}
                  options={state.categories.map((c) => ({ value: c.name, label: c.name }))}
                  placeholder="Add or select category"
                  emptyText="No categories added yet"
                  actionOption={{
                    label: 'Add New Category',
                    onClick: () => {
                      setAddingCategory(true);
                      setNewCategoryName('');
                    },
                  }}
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Brand</label>
              {addingBrand ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewBrand();
                      } else if (e.key === 'Escape') {
                        setAddingBrand(false);
                        setNewBrandName('');
                      }
                    }}
                    placeholder="New brand"
                    className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-white border border-[#0D9488] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewBrand}
                    className="px-2 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingBrand(false);
                      setNewBrandName('');
                    }}
                    className="p-2 text-[#64748B] border border-[#E2E8F0] rounded-md cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <AppSelect
                  value={brand}
                  onChange={setBrand}
                  options={state.brands.map((b) => ({ value: b.name, label: b.name }))}
                  placeholder="Add or select brand"
                  emptyText="No brands added yet"
                  actionOption={{
                    label: 'Add New Brand',
                    onClick: () => {
                      setAddingBrand(true);
                      setNewBrandName('');
                    },
                  }}
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Manufacturer</label>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="Manufacturer name"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Unit</label>
              <AppSelect
                value={unit}
                onChange={setUnit}
                placeholder="Select unit"
                options={state.units.map((u) => ({ value: u.symbol, label: u.symbol }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Default Selling Price
              </label>
              <input
                type="number"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Default Cost Price
              </label>
              <input
                type="number"
                value={baseCost}
                onChange={(e) => setBaseCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          {/* Attribute Builder */}
          <div className="p-3.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-40">
                <label className="block text-[11px] font-semibold text-[#1E293B] mb-1">
                  Attribute Name
                </label>
                <input
                  type="text"
                  value={attrName}
                  onChange={(e) => setAttrName(e.target.value)}
                  placeholder="Color / Size"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] font-semibold text-[#1E293B] mb-1">
                  Attribute Values (comma-separated)
                </label>
                <input
                  type="text"
                  value={attrValuesText}
                  onChange={(e) => setAttrValuesText(e.target.value)}
                  placeholder="Black, White, Blue"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
                />
              </div>
              <button
                type="button"
                onClick={handleAddAttribute}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#133A3A] rounded-md cursor-pointer"
              >
                Add / Update Attribute
              </button>
              <button
                type="button"
                onClick={() => generateCombinations(attributes)}
                className="px-3 py-1.5 text-xs font-semibold text-[#0D9488] bg-white border border-[#0D9488] rounded-md cursor-pointer"
              >
                Regenerate Variants
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {attributes.map((attr) => (
                <div
                  key={attr.name}
                  className="inline-flex items-center gap-2 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded text-xs"
                >
                  <span className="font-semibold text-[#1E293B]">{attr.name}:</span>
                  <span className="text-[#64748B]">{attr.values.join(', ')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = attributes.filter((a) => a.name !== attr.name);
                      setAttributes(next);
                      generateCombinations(next);
                    }}
                    className="text-[#DC2626] hover:opacity-75"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Generated Variant Matrix */}
          <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="px-3 py-2">Variant</th>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">Barcode</th>
                  <th className="px-3 py-2">Selling Price</th>
                  <th className="px-3 py-2">Cost Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {variantsDraft.map((v, idx) => (
                  <tr key={v.label}>
                    <td className="px-3 py-2 font-medium text-[#1E293B]">{v.label}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={v.sku}
                        onChange={(e) => {
                          const next = [...variantsDraft];
                          next[idx].sku = e.target.value;
                          setVariantsDraft(next);
                        }}
                        className="w-36 px-2 py-1 font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={v.barcode}
                        onChange={(e) => {
                          const next = [...variantsDraft];
                          next[idx].barcode = e.target.value;
                          setVariantsDraft(next);
                        }}
                        className="w-32 px-2 py-1 font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        value={v.sellingPrice}
                        onChange={(e) => {
                          const next = [...variantsDraft];
                          next[idx].sellingPrice = Number(e.target.value) || 0;
                          setVariantsDraft(next);
                        }}
                        className="w-24 px-2 py-1 font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        value={v.costPrice}
                        onChange={(e) => {
                          const next = [...variantsDraft];
                          next[idx].costPrice = Number(e.target.value) || 0;
                          setVariantsDraft(next);
                        }}
                        className="w-24 px-2 py-1 font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>
    </div>
  );
};
