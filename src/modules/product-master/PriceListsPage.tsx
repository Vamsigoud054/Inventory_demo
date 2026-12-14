import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Eye,
  Plus,
  Power,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  PriceList,
  PriceListItemRate,
  PriceListMethod,
  PriceListType,
  PricingScheme,
  RecordStatus,
  RoundOffMethod,
  VolumePricingTier,
} from '../../types/inventory';
import {
  calculateUnitPrice,
  canManagePriceLists,
  EffectivePriceListStatus,
  getPriceListValidityStatus,
  getProductBasePrice,
  normalizePricingMethod,
  priceListService,
  validateVolumeTiers,
} from '../../services/priceListService';
import { formatCurrency, formatDate, generateId, todayIsoDate } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

const ROUND_OFF_OPTIONS: RoundOffMethod[] = [
  'None',
  'Two Decimals',
  'Nearest Whole',
  'Nearest 5',
  'Nearest 10',
  'Ceil Whole',
  'Floor Whole',
];

function createDefaultTiers(basePrice: number): VolumePricingTier[] {
  const safeBase = Math.max(0, basePrice);
  return [
    { id: generateId('TIER'), minQty: 1, maxQty: 9, unitPrice: safeBase },
    {
      id: generateId('TIER'),
      minQty: 10,
      maxQty: 49,
      unitPrice: Math.round(safeBase * 0.9),
    },
    {
      id: generateId('TIER'),
      minQty: 50,
      maxQty: null,
      unitPrice: Math.round(safeBase * 0.8),
    },
  ];
}

export const PriceListsPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const isAdmin = canManagePriceLists(user);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | EffectivePriceListStatus>('All');
  const [currencyFilter, setCurrencyFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'All' | PriceListType>('All');

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [viewList, setViewList] = useState<PriceList | null>(null);
  const [editingList, setEditingList] = useState<PriceList | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PriceList | null>(null);
  const [statusToggleTarget, setStatusToggleTarget] = useState<{
    priceList: PriceList;
    nextStatus: RecordStatus;
  } | null>(null);

  // Simulator inside View Modal
  const [simProductId, setSimProductId] = useState('');
  const [simQty, setSimQty] = useState('1');

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceListType, setPriceListType] = useState<PriceListType>('Sales');
  const [currency, setCurrency] = useState<string>(state.organization.defaultCurrency || 'INR');
  const [status, setStatus] = useState<RecordStatus>('Active');
  const [pricingMethod, setPricingMethod] = useState<PriceListMethod>('Markdown');
  const [percentageValue, setPercentageValue] = useState('10');
  const [pricingScheme, setPricingScheme] = useState<PricingScheme>('Unit Pricing');
  const [roundOffMethod, setRoundOffMethod] = useState<RoundOffMethod>('Nearest Whole');
  const [validFrom, setValidFrom] = useState(todayIsoDate());
  const [validTo, setValidTo] = useState(todayIsoDate());
  const [appliesToAll, setAppliesToAll] = useState(true);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [itemRates, setItemRates] = useState<PriceListItemRate[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const visiblePriceLists = useMemo(
    () =>
      priceListService.getAllPriceLists(state, state.organization.id, {
        search,
        status: statusFilter,
        currency: currencyFilter,
        type: typeFilter,
      }),
    [state, search, statusFilter, currencyFilter, typeFilter]
  );

  const filteredCatalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return state.products;
    return state.products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [state.products, productSearch]);

  const openCreate = () => {
    if (!isAdmin) {
      showToast('Only an Organization Admin can create Price Lists.', 'warning');
      return;
    }
    setEditingList(null);
    setName('');
    setDescription('');
    setPriceListType('Sales');
    setCurrency(state.organization.defaultCurrency || 'INR');
    setStatus('Active');
    setPricingMethod('Markdown');
    setPercentageValue('10');
    setPricingScheme('Unit Pricing');
    setRoundOffMethod('Nearest Whole');
    setValidFrom(todayIsoDate());
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setValidTo(nextYear.toISOString().slice(0, 10));
    setAppliesToAll(state.products.length > 0);
    setSelectedProductIds(state.products.map((p) => p.id));
    setItemRates(
      state.products.map((p) => ({
        id: generateId('PLI'),
        productId: p.id,
        basePrice: p.sellingPrice,
        customPrice: p.sellingPrice,
        finalPrice: p.sellingPrice,
        volumeTiers: createDefaultTiers(p.sellingPrice),
      }))
    );
    setProductSearch('');
    setModalOpen(true);
  };

  const openEdit = (pl: PriceList) => {
    if (!isAdmin) {
      showToast('Only an Organization Admin can edit Price Lists.', 'warning');
      return;
    }
    const canonical = normalizePricingMethod(pl.pricingMethod);
    setEditingList(pl);
    setName(pl.name);
    setDescription(pl.description);
    setPriceListType(pl.priceListType || 'Sales');
    setCurrency(pl.currency);
    setStatus(pl.status);
    setPricingMethod(canonical);
    setPercentageValue(String(pl.percentageValue ?? 0));
    setPricingScheme(pl.pricingScheme || 'Unit Pricing');
    setRoundOffMethod(pl.roundOffMethod || 'None');
    setValidFrom(pl.validFrom);
    setValidTo(pl.validTo);
    setAppliesToAll(pl.appliesToAll);
    setSelectedProductIds(
      pl.appliesToAll ? state.products.map((p) => p.id) : pl.selectedProductIds
    );
    setItemRates(
      state.products.map((p) => {
        const base = getProductBasePrice(p, pl.priceListType || 'Sales');
        const found = pl.itemRates.find((r) => r.productId === p.id);
        return {
          id: found?.id || generateId('PLI'),
          productId: p.id,
          basePrice: base,
          customPrice: found ? found.customPrice : base,
          finalPrice: found?.finalPrice ?? base,
          volumeTiers:
            found?.volumeTiers && found.volumeTiers.length > 0
              ? found.volumeTiers.map((t) => ({ ...t }))
              : createDefaultTiers(base),
        };
      })
    );
    setProductSearch('');
    setModalOpen(true);
  };

  const openView = (pl: PriceList) => {
    setViewList(pl);
    const items = priceListService.fetchProductsForPriceList(
      state,
      pl.id,
      state.organization.id
    );
    setSimProductId(items[0]?.product.id || '');
    setSimQty('1');
  };

  const handlePricingSchemeChange = (nextScheme: PricingScheme) => {
    setPricingScheme(nextScheme);
    if (nextScheme === 'Volume Pricing') {
      setAppliesToAll(false);
      if (selectedProductIds.length === 0 && state.products.length > 0) {
        setSelectedProductIds(state.products.map((p) => p.id));
      }
      setItemRates((prev) =>
        state.products.map((p) => {
          const base = getProductBasePrice(p, priceListType);
          const existing = prev.find((r) => r.productId === p.id);
          return {
            id: existing?.id || generateId('PLI'),
            productId: p.id,
            basePrice: base,
            customPrice: existing?.customPrice ?? base,
            finalPrice: existing?.finalPrice ?? base,
            volumeTiers:
              existing?.volumeTiers && existing.volumeTiers.length > 0
                ? existing.volumeTiers
                : createDefaultTiers(base),
          };
        })
      );
    }
  };

  const handleTypeChange = (nextType: PriceListType) => {
    setPriceListType(nextType);
    setItemRates((prev) =>
      state.products.map((p) => {
        const base = getProductBasePrice(p, nextType);
        const existing = prev.find((r) => r.productId === p.id);
        return {
          id: existing?.id || generateId('PLI'),
          productId: p.id,
          basePrice: base,
          customPrice: existing ? existing.customPrice : base,
          finalPrice: existing?.finalPrice ?? base,
          volumeTiers: existing?.volumeTiers ?? createDefaultTiers(base),
        };
      })
    );
  };

  const handleSave = () => {
    setSaving(true);
    const pctNum = Number(percentageValue);
    const input = {
      name,
      description,
      priceListType,
      currency,
      pricingMethod,
      percentageValue: Number.isFinite(pctNum) ? pctNum : 0,
      pricingScheme,
      roundOffMethod,
      validFrom,
      validTo,
      appliesToAll,
      selectedProductIds,
      itemRates,
      status,
    };

    const res = editingList
      ? priceListService.updatePriceList(state, editingList.id, input, user)
      : priceListService.createPriceList(state, input, user);

    setSaving(false);
    if (!res.ok || !res.data) {
      showToast(res.error || 'Could not save Price List.', 'error');
      return;
    }

    setAppState(res.data.state);
    showToast(res.message || `Price list "${res.data.priceList.name}" saved.`, 'success');
    setModalOpen(false);
  };

  const handleConfirmToggleStatus = () => {
    if (!statusToggleTarget) return;
    const res = priceListService.togglePriceListStatus(
      state,
      statusToggleTarget.priceList.id,
      statusToggleTarget.nextStatus,
      user
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Could not update Price List status.', 'error');
      return;
    }
    setAppState(res.data.state);
    showToast(res.message || 'Price List status updated.', 'success');
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = priceListService.deletePriceList(state, deleteTarget.id, user);
    if (!res.ok || !res.data) {
      showToast(res.error || 'Could not delete Price List.', 'error');
      return;
    }
    setAppState(res.data);
    showToast(res.message || 'Price List deleted.', 'info');
  };

  const updateProductTiers = (
    productId: string,
    updater: (tiers: VolumePricingTier[]) => VolumePricingTier[]
  ) => {
    setItemRates((prev) =>
      prev.map((r) => {
        if (r.productId !== productId) return r;
        const nextTiers = updater(r.volumeTiers ?? []);
        return { ...r, volumeTiers: nextTiers };
      })
    );
  };

  const canonicalModalMethod = normalizePricingMethod(pricingMethod);
  const pctPreview = Math.max(0, Number(percentageValue) || 0);
  const dateRangeInvalid = Boolean(validFrom && validTo && validTo < validFrom);

  const viewModalItems = useMemo(() => {
    if (!viewList) return [];
    return priceListService.fetchProductsForPriceList(
      state,
      viewList.id,
      state.organization.id
    );
  }, [state, viewList]);

  const simulatedResult = useMemo(() => {
    if (!viewList || !simProductId) return null;
    const res = priceListService.calculateProductPrice(state, {
      priceListId: viewList.id,
      productId: simProductId,
      quantity: Math.max(1, Number(simQty) || 1),
      organizationId: state.organization.id,
      ignoreValidity: true,
    });
    return res.ok ? res.data ?? null : null;
  }, [state, viewList, simProductId, simQty]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Price Lists</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Maintain Retail, Wholesale, and Distributor pricing structures with markup, markdown, custom rates, volume tiers, and validity windows
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Price List
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            Read-only (Admin required to manage)
          </span>
        )}
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search price lists by name or description..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#0F766E]"
          />
        </div>
        <AppSelect
          size="sm"
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as 'All' | EffectivePriceListStatus)}
          options={[
            { value: 'All', label: 'All Statuses' },
            { value: 'Active', label: 'Active' },
            { value: 'Scheduled', label: 'Scheduled' },
            { value: 'Expired', label: 'Expired' },
            { value: 'Inactive', label: 'Inactive' },
          ]}
        />
        <AppSelect
          size="sm"
          value={currencyFilter}
          onChange={setCurrencyFilter}
          options={[
            { value: 'All', label: 'All Currencies' },
            { value: 'INR', label: 'INR (₹)' },
            { value: 'USD', label: 'USD ($)' },
            { value: 'EUR', label: 'EUR (€)' },
          ]}
        />
        <AppSelect
          size="sm"
          value={typeFilter}
          onChange={(v) => setTypeFilter(v as 'All' | PriceListType)}
          options={[
            { value: 'All', label: 'All Types (Sales & Purchase)' },
            { value: 'Sales', label: 'Sales Price Lists' },
            { value: 'Purchase', label: 'Purchase Price Lists' },
          ]}
        />
      </div>

      {/* Price Lists Grid */}
      {visiblePriceLists.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
          <p className="text-sm font-semibold text-[#1E293B]">
            {state.priceLists.length === 0
              ? 'No price lists created'
              : 'No price lists match your filters'}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            {state.priceLists.length === 0
              ? 'Create Retail, Wholesale, or Distributor pricing tiers for your products.'
              : 'Adjust your search query or clear the status, currency, or type filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visiblePriceLists.map((pl) => {
            const effectiveStatus = getPriceListValidityStatus(pl);
            const canonical = normalizePricingMethod(pl.pricingMethod);
            const coveredCount = pl.appliesToAll
              ? state.products.length
              : pl.selectedProductIds.length;

            return (
              <div
                key={pl.id}
                className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag className="w-4 h-4 text-[#0D9488] shrink-0" />
                      <h2 className="text-base font-semibold text-[#1E293B] truncate">
                        {pl.name}
                      </h2>
                    </div>
                    <StatusBadge label={effectiveStatus} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-2 line-clamp-2">
                    {pl.description || 'No description provided'}
                  </p>
                </div>

                <div className="space-y-1.5 text-xs border-t border-[#E2E8F0] pt-3">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Type &amp; Scheme</span>
                    <span className="font-medium text-[#1E293B] text-right">
                      {pl.priceListType} · {pl.pricingScheme}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Pricing Method</span>
                    <span className="font-medium text-[#1E293B] text-right">
                      {pl.pricingScheme === 'Volume Pricing'
                        ? 'Volume Tiered'
                        : canonical !== 'Custom Item Prices'
                        ? `${canonical} (${pl.percentageValue}%)`
                        : 'Custom Item Prices'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Round Off &amp; Currency</span>
                    <span className="font-medium text-[#1E293B] text-right">
                      {pl.roundOffMethod} · <span className="font-mono">{pl.currency}</span>
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Products Covered</span>
                    <span className="font-medium text-[#1E293B] text-right">
                      {pl.appliesToAll
                        ? `All Catalog (${coveredCount})`
                        : `${coveredCount} Product(s)`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Validity Window</span>
                    <span className="tabular-nums text-[#1E293B] text-right">
                      {formatDate(pl.validFrom)} – {formatDate(pl.validTo)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() =>
                        setStatusToggleTarget({
                          priceList: pl,
                          nextStatus: pl.status === 'Active' ? 'Inactive' : 'Active',
                        })
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                        pl.status === 'Active'
                          ? 'text-[#B45309] bg-[#F59E0B]/10 border-[#F59E0B]/25 hover:bg-[#F59E0B]/15'
                          : 'text-[#0F766E] bg-[#F0FDFA] border-[#0D9488]/25 hover:bg-[#CCFBF1]/40'
                      }`}
                      title={pl.status === 'Active' ? 'Deactivate Price List' : 'Activate Price List'}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {pl.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openView(pl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded hover:bg-slate-100 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Rates
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(pl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(pl)}
                          className="p-1.5 rounded text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                          title="Delete Price List"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View Effective Rates & Price Simulator Modal */}
      <Modal
        open={Boolean(viewList)}
        onClose={() => setViewList(null)}
        title={viewList ? `${viewList.name} — Pricing & Rules` : ''}
        subtitle={viewList?.description || undefined}
        size="xl"
      >
        {viewList && (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3 text-xs">
              <div>
                <span className="text-[#64748B] block">Status</span>
                <div className="mt-1">
                  <StatusBadge label={getPriceListValidityStatus(viewList)} />
                </div>
              </div>
              <div>
                <span className="text-[#64748B] block">Rule &amp; Scheme</span>
                <span className="font-semibold text-[#1E293B]">
                  {viewList.priceListType} · {viewList.pricingScheme}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block">Method / Round Off</span>
                <span className="font-semibold text-[#1E293B]">
                  {normalizePricingMethod(viewList.pricingMethod)}
                  {normalizePricingMethod(viewList.pricingMethod) !== 'Custom Item Prices'
                    ? ` (${viewList.percentageValue}%)`
                    : ''}{' '}
                  · {viewList.roundOffMethod}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block">Validity &amp; Updated By</span>
                <span className="font-medium text-[#1E293B]">
                  {formatDate(viewList.validFrom)} – {formatDate(viewList.validTo)}
                </span>
                <span className="block text-[11px] text-[#64748B]">
                  By {viewList.updatedBy}
                </span>
              </div>
            </div>

            {/* Interactive Price Calculator */}
            {viewModalItems.length > 0 && (
              <div className="bg-[#F0FDFA] border border-[#CCFBF1] rounded-md p-3.5">
                <p className="text-xs font-bold text-[#133A3A] mb-2">
                  Price Calculation Preview
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#133A3A] mb-1">
                      Product
                    </label>
                    <AppSelect
                      size="sm"
                      value={simProductId}
                      onChange={setSimProductId}
                      options={viewModalItems.map((i) => ({
                        value: i.product.id,
                        label: `${i.product.name} (${i.product.sku})`,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#133A3A] mb-1">
                      Transaction Quantity
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={simQty}
                      onChange={(e) => setSimQty(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#99F6E4] rounded-md"
                    />
                  </div>
                  <div className="bg-white border border-[#99F6E4] rounded-md px-3 py-1.5 text-xs">
                    {simulatedResult ? (
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] text-[#64748B] block">
                            {simulatedResult.appliedRule}
                          </span>
                          <span className="font-mono font-bold text-[#0F766E]">
                            {formatCurrency(simulatedResult.unitPrice, viewList.currency)} / unit
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-[#64748B] block">Line Total</span>
                          <span className="font-mono font-bold text-[#1E293B]">
                            {formatCurrency(
                              simulatedResult.unitPrice * Math.max(1, Number(simQty) || 1),
                              viewList.currency
                            )}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-[#64748B]">Select a product</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Rates Table */}
            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3.5 py-2.5">Product</th>
                    <th className="px-3.5 py-2.5">SKU</th>
                    <th className="px-3.5 py-2.5 text-right">
                      Base {viewList.priceListType === 'Purchase' ? 'Cost' : 'Selling'} Price
                    </th>
                    <th className="px-3.5 py-2.5 text-right">
                      {viewList.pricingScheme === 'Volume Pricing'
                        ? 'Volume Pricing Tiers'
                        : 'Price List Rate'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {viewModalItems.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-[#64748B]">
                        No products linked to this Price List.
                      </td>
                    </tr>
                  ) : (
                    viewModalItems.map(({ product, entry, basePrice, unitPrice }) => (
                      <tr key={product.id}>
                        <td className="px-3.5 py-2.5 font-medium text-[#1E293B]">
                          {product.name}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[#64748B]">
                          {product.sku}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-[#64748B]">
                          {formatCurrency(basePrice, viewList.currency)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-[#1E293B]">
                          {viewList.pricingScheme === 'Volume Pricing' &&
                          entry?.volumeTiers &&
                          entry.volumeTiers.length > 0 ? (
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {entry.volumeTiers.map((t) => (
                                <span
                                  key={t.id}
                                  className="px-2 py-0.5 rounded bg-[#F0FDFA] border border-[#CCFBF1] text-[11px] text-[#0F766E]"
                                >
                                  {t.minQty}–{t.maxQty ?? '∞'}:{' '}
                                  {formatCurrency(t.unitPrice, viewList.currency)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            formatCurrency(unitPrice, viewList.currency)
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingList ? 'Edit Price List' : 'Create New Price List'}
        subtitle="Configure pricing rules, validity dates, and product rates linked to Product Catalogue."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : editingList
                ? 'Update Price List'
                : 'Save Price List'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Basic Information */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2.5">
              Basic Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Price List Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Wholesale Price List"
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Price List Type
                </label>
                <AppSelect
                  value={priceListType}
                  onChange={(v) => handleTypeChange(v as PriceListType)}
                  options={[
                    { value: 'Sales', label: 'Sales' },
                    { value: 'Purchase', label: 'Purchase' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Currency <span className="text-[#DC2626]">*</span>
                </label>
                <AppSelect
                  value={currency}
                  onChange={setCurrency}
                  options={[
                    { value: 'INR', label: 'INR (₹)' },
                    { value: 'USD', label: 'USD ($)' },
                    { value: 'EUR', label: 'EUR (€)' },
                  ]}
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe customer segment or pricing policy"
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Status
                </label>
                <AppSelect
                  value={status}
                  onChange={(v) => setStatus(v as RecordStatus)}
                  options={[
                    { value: 'Active', label: 'Active' },
                    { value: 'Inactive', label: 'Inactive' },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Pricing Configuration */}
          <div className="pt-3 border-t border-[#E2E8F0]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2.5">
              Pricing Configuration &amp; Validity
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Pricing Scheme
                </label>
                <AppSelect
                  value={pricingScheme}
                  onChange={(v) => handlePricingSchemeChange(v as PricingScheme)}
                  options={[
                    { value: 'Unit Pricing', label: 'Unit Pricing' },
                    { value: 'Volume Pricing', label: 'Volume Pricing' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Pricing Method
                </label>
                <AppSelect
                  value={canonicalModalMethod}
                  disabled={pricingScheme === 'Volume Pricing'}
                  onChange={(v) => {
                    const m = v as PriceListMethod;
                    setPricingMethod(m);
                    if (normalizePricingMethod(m) === 'Custom Item Prices') {
                      setAppliesToAll(false);
                    }
                  }}
                  options={[
                    { value: 'Markup', label: 'Markup' },
                    { value: 'Markdown', label: 'Markdown' },
                    { value: 'Custom Item Prices', label: 'Custom Item Prices' },
                  ]}
                />
              </div>

              {pricingScheme === 'Unit Pricing' && canonicalModalMethod !== 'Custom Item Prices' ? (
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    {canonicalModalMethod === 'Markup' ? 'Markup Percentage (%)' : 'Markdown Percentage (%)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={canonicalModalMethod === 'Markdown' ? 100 : 1000}
                    step="any"
                    value={percentageValue}
                    onChange={(e) => setPercentageValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Round Off Price
                  </label>
                  <AppSelect
                    value={roundOffMethod}
                    onChange={(v) => setRoundOffMethod(v as RoundOffMethod)}
                    options={ROUND_OFF_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
                  />
                </div>
              )}

              {pricingScheme === 'Unit Pricing' && canonicalModalMethod !== 'Custom Item Prices' && (
                <div>
                  <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                    Round Off Price
                  </label>
                  <AppSelect
                    value={roundOffMethod}
                    onChange={(v) => setRoundOffMethod(v as RoundOffMethod)}
                    options={ROUND_OFF_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Valid From <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Valid Until <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="date"
                  value={validTo}
                  onChange={(e) => setValidTo(e.target.value)}
                  className={`w-full px-3 py-2 text-sm bg-[#F8FAFC] border rounded-md ${
                    dateRangeInvalid ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
                  }`}
                />
                {dateRangeInvalid && (
                  <p className="text-[11px] text-[#DC2626] mt-1">
                    Valid Until must be on or after Valid From.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Product Pricing Section */}
          <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Product Pricing ({state.products.length} in Product Catalogue)
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Select products from Product Catalogue to apply pricing rules or configure custom/volume prices.
                </p>
              </div>
              {pricingScheme === 'Unit Pricing' && canonicalModalMethod !== 'Custom Item Prices' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={appliesToAll}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAppliesToAll(next);
                      if (next) {
                        setSelectedProductIds(state.products.map((p) => p.id));
                      }
                    }}
                    className="w-4 h-4 rounded border-[#E2E8F0] accent-[#0F766E]"
                  />
                  Apply to all catalog products
                </label>
              )}
            </div>

            {state.products.length === 0 ? (
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-6 text-center text-xs text-[#64748B]">
                No products found in Product Catalogue. Add products first to assign Price List rates.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Filter catalog products by name or SKU..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                  {!appliesToAll && (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedProductIds(state.products.map((p) => p.id))}
                        className="px-2.5 py-1 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded hover:bg-[#CCFBF1]/50 cursor-pointer"
                      >
                        Select All ({state.products.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedProductIds([])}
                        className="px-2.5 py-1 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded hover:bg-slate-50 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {pricingScheme === 'Unit Pricing' ? (
                  <div className="border border-[#E2E8F0] rounded-md max-h-72 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] sticky top-0">
                        <tr>
                          {!appliesToAll && <th className="px-3 py-2 w-8">Use</th>}
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2">SKU</th>
                          <th className="px-3 py-2 text-right">
                            Base {priceListType === 'Purchase' ? 'Cost' : 'Price'}
                          </th>
                          {canonicalModalMethod === 'Custom Item Prices' && (
                            <th className="px-3 py-2 text-right">Custom Rate</th>
                          )}
                          <th className="px-3 py-2 text-right">Calculated Final Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                        {filteredCatalogProducts.map((p) => {
                          const isChecked = appliesToAll || selectedProductIds.includes(p.id);
                          const base = getProductBasePrice(p, priceListType);
                          const rateObj = itemRates.find((r) => r.productId === p.id);
                          const finalPrice = calculateUnitPrice(
                            base,
                            canonicalModalMethod,
                            pctPreview,
                            roundOffMethod,
                            rateObj?.customPrice ?? base
                          );

                          return (
                            <tr key={p.id} className={isChecked ? 'bg-white' : 'bg-slate-50/50 opacity-75'}>
                              {!appliesToAll && (
                                <td className="px-3 py-2">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedProductIds((prev) =>
                                          prev.includes(p.id) ? prev : [...prev, p.id]
                                        );
                                      } else {
                                        setSelectedProductIds((prev) =>
                                          prev.filter((id) => id !== p.id)
                                        );
                                      }
                                    }}
                                    className="w-3.5 h-3.5 accent-[#0F766E]"
                                  />
                                </td>
                              )}
                              <td className="px-3 py-2 font-medium text-[#1E293B]">{p.name}</td>
                              <td className="px-3 py-2 font-mono text-[#64748B]">{p.sku}</td>
                              <td className="px-3 py-2 text-right font-mono text-[#64748B]">
                                {formatCurrency(base, currency)}
                              </td>
                              {canonicalModalMethod === 'Custom Item Prices' && (
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    disabled={!isChecked}
                                    value={rateObj?.customPrice ?? base}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value) || 0);
                                      setItemRates((prev) => {
                                        const exists = prev.some((r) => r.productId === p.id);
                                        if (exists) {
                                          return prev.map((r) =>
                                            r.productId === p.id ? { ...r, customPrice: val } : r
                                          );
                                        }
                                        return [
                                          ...prev,
                                          { id: generateId('PLI'), productId: p.id, customPrice: val },
                                        ];
                                      });
                                    }}
                                    className="w-28 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded disabled:opacity-50"
                                  />
                                </td>
                              )}
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#0F766E]">
                                {isChecked ? formatCurrency(finalPrice, currency) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  /* Volume Pricing Configurator */
                  <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                    {filteredCatalogProducts.map((p) => {
                      const isChecked = selectedProductIds.includes(p.id);
                      const base = getProductBasePrice(p, priceListType);
                      const rateObj = itemRates.find((r) => r.productId === p.id);
                      const tiers = rateObj?.volumeTiers ?? [];
                      const tierErr = isChecked ? validateVolumeTiers(tiers) : null;

                      return (
                        <div
                          key={p.id}
                          className={`border rounded-md p-3 ${
                            isChecked
                              ? 'border-[#CBD5E1] bg-white'
                              : 'border-[#E2E8F0] bg-[#F8FAFC]/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#1E293B]">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedProductIds((prev) =>
                                      prev.includes(p.id) ? prev : [...prev, p.id]
                                    );
                                    if (tiers.length === 0) {
                                      updateProductTiers(p.id, () => createDefaultTiers(base));
                                    }
                                  } else {
                                    setSelectedProductIds((prev) =>
                                      prev.filter((id) => id !== p.id)
                                    );
                                  }
                                }}
                                className="w-4 h-4 accent-[#0F766E]"
                              />
                              <span>{p.name}</span>
                              <span className="font-mono font-normal text-[#64748B]">
                                ({p.sku})
                              </span>
                            </label>
                            <div className="flex items-center gap-3 text-xs">
                              <span className="text-[#64748B] tabular-nums">
                                Base: <strong className="font-mono text-[#1E293B]">{formatCurrency(base, currency)}</strong>
                              </span>
                              {isChecked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateProductTiers(p.id, (prev) => {
                                      const last = prev[prev.length - 1];
                                      const nextMin =
                                        last && last.maxQty !== null
                                          ? last.maxQty + 1
                                          : last
                                          ? last.minQty + 10
                                          : 1;
                                      return [
                                        ...prev,
                                        {
                                          id: generateId('TIER'),
                                          minQty: nextMin,
                                          maxQty: null,
                                          unitPrice: base,
                                        },
                                      ];
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded hover:bg-[#CCFBF1]/50 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  Add Tier
                                </button>
                              )}
                            </div>
                          </div>

                          {isChecked && (
                            <div className="mt-2.5 space-y-2">
                              <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold text-[#64748B] px-1">
                                <span className="col-span-3">Min Qty *</span>
                                <span className="col-span-4">Max Qty (empty = above)</span>
                                <span className="col-span-4">Unit Price ({currency}) *</span>
                                <span className="col-span-1" />
                              </div>
                              {tiers.map((tier, tidx) => (
                                <div key={tier.id} className="grid grid-cols-12 gap-2 items-center">
                                  <input
                                    type="number"
                                    min="1"
                                    value={tier.minQty}
                                    onChange={(e) => {
                                      const val = Math.max(1, Number(e.target.value) || 1);
                                      updateProductTiers(p.id, (prev) =>
                                        prev.map((t, i) =>
                                          i === tidx ? { ...t, minQty: val } : t
                                        )
                                      );
                                    }}
                                    className="col-span-3 px-2 py-1 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                                  />
                                  <input
                                    type="number"
                                    min={tier.minQty}
                                    placeholder="And above"
                                    value={tier.maxQty === null ? '' : tier.maxQty}
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      const val = raw === '' ? null : Math.max(1, Number(raw) || 1);
                                      updateProductTiers(p.id, (prev) =>
                                        prev.map((t, i) =>
                                          i === tidx ? { ...t, maxQty: val } : t
                                        )
                                      );
                                    }}
                                    className="col-span-4 px-2 py-1 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                                  />
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={tier.unitPrice}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value) || 0);
                                      updateProductTiers(p.id, (prev) =>
                                        prev.map((t, i) =>
                                          i === tidx ? { ...t, unitPrice: val } : t
                                        )
                                      );
                                    }}
                                    className="col-span-4 px-2 py-1 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                                  />
                                  <button
                                    type="button"
                                    disabled={tiers.length <= 1}
                                    onClick={() =>
                                      updateProductTiers(p.id, (prev) =>
                                        prev.filter((_, i) => i !== tidx)
                                      )
                                    }
                                    className="col-span-1 p-1 text-[#64748B] hover:text-[#DC2626] disabled:opacity-30 cursor-pointer flex justify-center"
                                    title="Remove Tier"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                              {tierErr && (
                                <p className="text-[11px] text-[#DC2626] font-medium pt-0.5">
                                  {tierErr}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* Activate / Deactivate Confirmation */}
      <ConfirmModal
        open={Boolean(statusToggleTarget)}
        onClose={() => setStatusToggleTarget(null)}
        onConfirm={handleConfirmToggleStatus}
        danger={statusToggleTarget?.nextStatus === 'Inactive'}
        title={
          statusToggleTarget?.nextStatus === 'Active'
            ? 'Activate Price List'
            : 'Deactivate Price List'
        }
        message={
          statusToggleTarget?.nextStatus === 'Active'
            ? `Activate "${statusToggleTarget?.priceList.name}" so it can be applied to eligible transactions within its validity window?`
            : `Deactivate "${statusToggleTarget?.priceList.name}"? Existing transactions keep their historical prices, and new orders will no longer apply this Price List.`
        }
        confirmLabel={
          statusToggleTarget?.nextStatus === 'Active' ? 'Activate' : 'Deactivate'
        }
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Price List"
        message={`Permanently delete "${deleteTarget?.name}"? Price lists referenced by existing Sales Orders or Purchase Orders cannot be deleted.`}
        confirmLabel="Delete"
      />
    </div>
  );
};
