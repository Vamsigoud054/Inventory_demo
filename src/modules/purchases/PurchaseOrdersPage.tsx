import React, { useMemo, useState } from 'react';
import { Bell, Check, Eye, PackageCheck, Plus, Search, Trash2, Warehouse, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { approvePurchaseOrder, createPurchaseOrder } from '../../services/inventoryEngine';
import { priceListService } from '../../services/priceListService';
import { PurchaseOrder } from '../../types/inventory';
import { formatCurrency, formatDate, todayIsoDate } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

interface DraftPoLine {
  productId: string;
  warehouseId: string;
  orderedQty: string;
  unitCost: string;
  taxPercent: string;
}

export const PurchaseOrdersPage: React.FC = () => {
  const { state, user, navigate, updateState, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'purchases');
  const isAdmin = user?.role === 'Admin';
  const isManager = user?.role === 'Inventory Manager';
  const currency = state.organization.defaultCurrency;

  const pendingApprovalPos = useMemo(
    () => state.purchaseOrders.filter((po) => po.status === 'Pending Approval'),
    [state.purchaseOrders]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewPo, setViewPo] = useState<PurchaseOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null);

  const trackedGoods = useMemo(
    () => state.products.filter((p) => p.productType === 'Goods' && p.status === 'Active'),
    [state.products]
  );
  const activeWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );

  const [supplierId, setSupplierId] = useState('');
  const [selectedPriceListId, setSelectedPriceListId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftPoLine[]>([]);
  const [splitPanelOpen, setSplitPanelOpen] = useState(false);
  const [splitProductId, setSplitProductId] = useState('');
  const [splitTaxPercent, setSplitTaxPercent] = useState('18');
  const [splitAllocations, setSplitAllocations] = useState<
    Record<string, { selected: boolean; qty: string }>
  >({});

  const applicablePurchasePriceLists = useMemo(
    () =>
      priceListService.fetchApplicablePriceLists(state, {
        organizationId: state.organization.id,
        type: 'Purchase',
        asOfDate: orderDate,
      }),
    [state, orderDate]
  );

  const resolveLineUnitCost = (
    prodId: string,
    qty: number,
    plId: string,
    asOf: string = orderDate
  ): number => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return 0;
    if (!plId) return prod.costPrice;
    const calc = priceListService.calculateProductPrice(state, {
      priceListId: plId,
      productId: prodId,
      quantity: Math.max(1, qty),
      asOfDate: asOf,
      organizationId: state.organization.id,
    });
    return calc.ok && calc.data ? calc.data.unitPrice : prod.costPrice;
  };

  const handlePriceListChange = (nextPlId: string) => {
    setSelectedPriceListId(nextPlId);
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        unitCost: String(
          resolveLineUnitCost(l.productId, Number(l.orderedQty) || 1, nextPlId)
        ),
      }))
    );
  };

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.purchaseOrders.filter((po) => {
      if (statusFilter !== 'All' && po.status !== statusFilter) return false;
      if (q) {
        const sup = state.suppliers.find((s) => s.id === po.supplierId);
        const hit =
          po.poNumber.toLowerCase().includes(q) ||
          (sup?.name.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.purchaseOrders, state.suppliers, search, statusFilter]);

  const [deselectedSyncedIds, setDeselectedSyncedIds] = useState<string[]>([]);

  const newProductNotifications = useMemo(
    () =>
      state.notifications.filter(
        (n) =>
          !n.bannerDismissed &&
          n.targetRoute === 'purchase-orders' &&
          Boolean(n.relatedProductId)
      ),
    [state.notifications]
  );

  const syncedLinkedProducts = useMemo(() => {
    const seen = new Set<string>();
    const list: typeof trackedGoods = [];
    for (const notif of newProductNotifications) {
      if (!notif.relatedProductId || seen.has(notif.relatedProductId)) continue;
      const prod = trackedGoods.find((p) => p.id === notif.relatedProductId);
      if (prod) {
        seen.add(prod.id);
        list.push(prod);
      }
    }
    return list;
  }, [newProductNotifications, trackedGoods]);

  const selectedSyncedProducts = useMemo(
    () => syncedLinkedProducts.filter((p) => !deselectedSyncedIds.includes(p.id)),
    [syncedLinkedProducts, deselectedSyncedIds]
  );

  const pendingSyncedToAdd = useMemo(
    () => syncedLinkedProducts.filter((p) => !lines.some((l) => l.productId === p.id)),
    [syncedLinkedProducts, lines]
  );

  const toggleSyncedSelection = (productId: string) => {
    setDeselectedSyncedIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const dismissNotification = (notifId: string) => {
    updateState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notifId ? { ...n, read: true, bannerDismissed: true } : n
      ),
    }));
  };

  const dismissAllNotifications = () => {
    setDeselectedSyncedIds([]);
    updateState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        !n.bannerDismissed &&
        n.targetRoute === 'purchase-orders' &&
        Boolean(n.relatedProductId)
          ? { ...n, read: true, bannerDismissed: true }
          : n
      ),
    }));
  };

  const openCreate = (preselectedProductIds: string[] = []) => {
    if (trackedGoods.length === 0) {
      showToast('Add an active Goods product in Product Catalogue before creating a purchase order.', 'warning');
      return;
    }
    const today = todayIsoDate();
    setSupplierId('');
    setSelectedPriceListId('');
    setOrderDate(today);
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    setExpectedDeliveryDate(nextWeek.toISOString().slice(0, 10));
    setNotes('');
    const matchedProducts = preselectedProductIds
      .map((id) => trackedGoods.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    setLines(
      matchedProducts.length > 0
        ? matchedProducts.map((prod) => ({
            productId: prod.id,
            warehouseId: '',
            orderedQty: '0',
            unitCost: String(prod.costPrice),
            taxPercent: '18',
          }))
        : [
            {
              productId: '',
              warehouseId: '',
              orderedQty: '0',
              unitCost: '0',
              taxPercent: '18',
            },
          ]
    );
    setSplitPanelOpen(false);
    setSplitProductId(matchedProducts[0]?.id ?? '');
    setSplitTaxPercent('18');
    setSplitAllocations({});
    setCreateOpen(true);
  };

  const addPendingSyncedProductsToLines = () => {
    if (pendingSyncedToAdd.length === 0) return;
    const addedRows: DraftPoLine[] = pendingSyncedToAdd.map((prod) => ({
      productId: prod.id,
      warehouseId: '',
      orderedQty: '0',
      unitCost: String(resolveLineUnitCost(prod.id, 1, selectedPriceListId)),
      taxPercent: '18',
    }));
    setLines((prev) => {
      const nonEmpty = prev.filter((l) => l.productId !== '' || l.warehouseId !== '');
      return [...nonEmpty, ...addedRows];
    });
  };

  const initSplitPanelForProduct = (targetProductId: string, existingLines: DraftPoLine[]) => {
    const nextAlloc: Record<string, { selected: boolean; qty: string }> = {};
    for (const wh of activeWarehouses) {
      const existing = existingLines.find(
        (l) => l.productId === targetProductId && l.warehouseId === wh.id
      );
      nextAlloc[wh.id] = {
        selected: Boolean(existing),
        qty: existing ? existing.orderedQty : '0',
      };
    }
    const matchingLine = existingLines.find((l) => l.productId === targetProductId);
    setSplitProductId(targetProductId);
    setSplitTaxPercent(matchingLine?.taxPercent || '18');
    setSplitAllocations(nextAlloc);
  };

  const toggleSplitPanel = () => {
    if (splitPanelOpen) {
      setSplitPanelOpen(false);
      return;
    }
    const defaultProdId =
      lines.find((l) => l.productId)?.productId || splitProductId || '';
    initSplitPanelForProduct(defaultProdId, lines);
    setSplitPanelOpen(true);
  };

  const addAnotherWarehouseForLine = (idx: number) => {
    const source = lines[idx];
    if (!source || !source.productId) {
      showToast('Select a product on this row first before adding another warehouse.', 'warning');
      return;
    }
    const newLine: DraftPoLine = {
      productId: source.productId,
      warehouseId: '',
      orderedQty: '0',
      unitCost: String(
        resolveLineUnitCost(source.productId, 1, selectedPriceListId)
      ),
      taxPercent: source.taxPercent || '18',
    };
    setLines((prev) => [
      ...prev.slice(0, idx + 1),
      newLine,
      ...prev.slice(idx + 1),
    ]);
  };

  const applySplitToLines = () => {
    if (!splitProductId) {
      showToast('Select a product to distribute across warehouses.', 'error');
      return;
    }
    const chosen = activeWarehouses
      .map((wh) => ({
        wh,
        alloc: splitAllocations[wh.id] || { selected: false, qty: '0' },
      }))
      .filter(({ alloc }) => alloc.selected && (Number(alloc.qty) || 0) > 0);

    if (chosen.length === 0) {
      showToast('Select at least one warehouse and enter a quantity greater than 0.', 'error');
      return;
    }

    const newSplitLines: DraftPoLine[] = chosen.map(({ wh, alloc }) => {
      const qtyNum = Math.max(1, Number(alloc.qty) || 1);
      return {
        productId: splitProductId,
        warehouseId: wh.id,
        orderedQty: String(qtyNum),
        unitCost: String(
          resolveLineUnitCost(splitProductId, qtyNum, selectedPriceListId)
        ),
        taxPercent: splitTaxPercent || '18',
      };
    });

    setLines((prev) => {
      const preserved = prev.filter(
        (l) => l.productId !== splitProductId && !(l.productId === '' && l.warehouseId === '')
      );
      return [...preserved, ...newSplitLines];
    });
    setSplitPanelOpen(false);
    showToast(
      `Allocated product across ${chosen.length} warehouse${chosen.length > 1 ? 's' : ''}.`,
      'success'
    );
  };

  const totals = useMemo(() => {
    const subtotal = lines.reduce(
      (s, l) => s + (Math.max(0, Number(l.orderedQty) || 0) * Math.max(0, Number(l.unitCost) || 0)),
      0
    );
    const taxTotal = lines.reduce((s, l) => {
      const qty = Math.max(0, Number(l.orderedQty) || 0);
      const cost = Math.max(0, Number(l.unitCost) || 0);
      const tax = Math.max(0, Number(l.taxPercent) || 0);
      return s + (qty * cost * tax) / 100;
    }, 0);
    return { subtotal, taxTotal, grandTotal: subtotal + taxTotal };
  }, [lines]);

  const handleCreate = (approveImmediately: boolean) => {
    const appliedPl = selectedPriceListId
      ? applicablePurchasePriceLists.find((pl) => pl.id === selectedPriceListId)
      : undefined;
    const res = createPurchaseOrder(
      state,
      {
        supplierId,
        priceListId: appliedPl?.id,
        priceListName: appliedPl?.name,
        orderDate,
        expectedDeliveryDate,
        notes,
        approveImmediately: isAdmin ? false : approveImmediately,
        createdByRole: user?.role,
        lines: lines.map((l) => ({
          productId: l.productId,
          warehouseId: l.warehouseId,
          orderedQty: Math.max(0, Number(l.orderedQty) || 0),
          unitCost: Math.max(0, Number(l.unitCost) || 0),
          taxPercent: Math.max(0, Number(l.taxPercent) || 0),
        })),
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not create PO.', 'error');
      return;
    }
    const orderedIds = new Set(lines.map((l) => l.productId));
    setDeselectedSyncedIds((prev) => prev.filter((id) => !orderedIds.has(id)));
    setAppState(res.state);
    showToast(res.message || 'Purchase Order created.', 'success');
    setCreateOpen(false);
  };

  const handleApprovePo = (po: PurchaseOrder) => {
    const res = approvePurchaseOrder(
      state,
      po.id,
      user?.name ?? 'Demo Manager',
      user?.role
    );
    if (!res.ok) {
      showToast(res.error || 'Could not accept PO.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || `${po.poNumber} accepted and fetched to GRN.`, 'success');
  };

  const handleCancelPo = (po: PurchaseOrder) => {
    updateState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((item) =>
        item.id === po.id ? { ...item, status: 'Cancelled' } : item
      ),
    }));
    showToast(`${po.poNumber} cancelled.`, 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Purchase Orders</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Create supplier purchase orders, approve procurement, and receive stock via GRN
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Purchase Order
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      {isManager && pendingApprovalPos.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-amber-700 shrink-0" />
              <h2 className="text-xs font-bold text-amber-950 uppercase tracking-wider">
                Purchase Orders Awaiting Manager Acceptance
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-amber-600 text-white tabular-nums">
                {pendingApprovalPos.length} Pending
              </span>
            </div>
            <p className="text-xs text-amber-800">
              Accept an Admin-created Purchase Order to fetch its GRN into Goods Received Notes.
            </p>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {pendingApprovalPos.map((po) => {
              const sup = state.suppliers.find((s) => s.id === po.supplierId);
              const totalOrderedQty = po.lines.reduce((sum, l) => sum + l.orderedQty, 0);
              return (
                <div
                  key={po.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-xs text-[#1E293B]">
                        {po.poNumber}
                      </span>
                      <StatusBadge label={po.status} />
                      <span className="text-xs font-medium text-[#1E293B]">
                        {sup?.name ?? 'Supplier'}
                      </span>
                      <span className="text-[#64748B] text-xs">·</span>
                      <span className="text-xs font-mono font-semibold text-[#1E293B] tabular-nums">
                        {formatCurrency(po.grandTotal, currency)}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B]">
                      Created by <strong className="text-[#1E293B]">{po.createdBy}</strong> ·{' '}
                      {po.lines.length} line{po.lines.length !== 1 ? 's' : ''} ({totalOrderedQty} qty) · Expected{' '}
                      {formatDate(po.expectedDeliveryDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={() => setViewPo(po)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprovePo(po)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept PO &amp; Fetch GRN
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {newProductNotifications.length > 0 ? (
        <div className="bg-white border border-[#CCFBF1] rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#F0FDFA] border-b border-[#CCFBF1] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#0F766E] shrink-0" />
              <h2 className="text-xs font-bold text-[#133A3A] uppercase tracking-wider">
                Catalogue Products Synced to Purchase Orders
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#0F766E] text-white tabular-nums">
                {newProductNotifications.length} New
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-[#0F766E]">
                Products added in Product Catalogue come to Purchase Orders automatically.
              </p>
              {canEdit && syncedLinkedProducts.length > 1 && (
                <button
                  type="button"
                  disabled={selectedSyncedProducts.length === 0}
                  onClick={() => openCreate(selectedSyncedProducts.map((p) => p.id))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 disabled:cursor-not-allowed rounded-md cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {selectedSyncedProducts.length === syncedLinkedProducts.length
                    ? `Create PO for All (${syncedLinkedProducts.length})`
                    : `Create PO for Selected (${selectedSyncedProducts.length})`}
                </button>
              )}
              {canEdit && newProductNotifications.length > 1 && (
                <button
                  type="button"
                  onClick={dismissAllNotifications}
                  className="text-xs font-semibold text-[#0F766E] hover:text-[#115E59] underline cursor-pointer shrink-0"
                >
                  Dismiss All
                </button>
              )}
            </div>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {newProductNotifications.map((notif) => {
              const linkedProduct = notif.relatedProductId
                ? trackedGoods.find((p) => p.id === notif.relatedProductId)
                : undefined;
              const isSelected = linkedProduct
                ? !deselectedSyncedIds.includes(linkedProduct.id)
                : false;
              return (
                <div
                  key={notif.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {canEdit && syncedLinkedProducts.length > 1 && linkedProduct && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSyncedSelection(linkedProduct.id)}
                        aria-label={`Select ${linkedProduct.name} for combined PO`}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E] cursor-pointer shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#0F766E]/10 text-[#0F766E] border border-[#0F766E]/20">
                          {notif.title}
                        </span>
                        {linkedProduct && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E293B]">
                            <span className="font-mono font-semibold text-[#0F766E]">
                              {linkedProduct.sku}
                            </span>
                            <span>{linkedProduct.name}</span>
                            <span className="text-[#64748B]">·</span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              Base Cost: {formatCurrency(linkedProduct.costPrice, currency)}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#475569]">{notif.message}</p>
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                      {linkedProduct && (
                        <button
                          type="button"
                          onClick={() => openCreate([linkedProduct.id])}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Create PO
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => dismissNotification(notif.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
                        title="Dismiss notification"
                      >
                        <X className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#0F766E] shrink-0" />
            <p className="text-xs text-[#64748B]">
              Products added in Product Catalogue come to Purchase Orders automatically for supplier ordering.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('product-catalogue')}
            className="px-3 py-1.5 text-xs font-semibold text-[#0D9488] bg-[#0D9488]/10 hover:bg-[#0D9488]/15 rounded-md cursor-pointer shrink-0"
          >
            Go to Product Catalogue
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PO # or supplier name..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All PO Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Pending Approval">Pending Approval</option>
          <option value="Approved">Approved</option>
          <option value="Partially Received">Partially Received</option>
          <option value="Received">Received</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                <th className="px-4 py-3">PO #</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Order Date</th>
                <th className="px-4 py-3">Expected Delivery</th>
                <th className="px-4 py-3">Receiving Progress</th>
                <th className="px-4 py-3 text-right">Total Cost</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filteredPos.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#64748B]">
                    No purchase orders found. Add products and create your first purchase order.
                  </td>
                </tr>
              )}
              {filteredPos.map((po) => {
                const sup = state.suppliers.find((s) => s.id === po.supplierId);
                const ordered = po.lines.reduce((s, l) => s + l.orderedQty, 0);
                const received = po.lines.reduce((s, l) => s + l.receivedAcceptedQty, 0);
                const destWhNames = Array.from(
                  new Set(
                    po.lines
                      .map((l) => state.warehouses.find((w) => w.id === l.warehouseId)?.name)
                      .filter(Boolean)
                  )
                ) as string[];
                return (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#1E293B]">
                      {po.poNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#1E293B]">
                        {sup?.name ?? 'Supplier'}
                      </div>
                      {destWhNames.length > 0 && (
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {destWhNames.length === 1
                            ? destWhNames[0]
                            : `${destWhNames.length} warehouses: ${destWhNames.join(', ')}`}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#64748B] tabular-nums">
                      {formatDate(po.orderDate)}
                    </td>
                    <td className="px-4 py-3 text-[#64748B] tabular-nums">
                      {formatDate(po.expectedDeliveryDate)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {received}/{ordered} accepted
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#1E293B] tabular-nums">
                      {formatCurrency(po.grandTotal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={po.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewPo(po)}
                          className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                          title="View PO"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && (po.status === 'Draft' || po.status === 'Pending Approval') && (
                          isManager ? (
                            <button
                              type="button"
                              onClick={() => handleApprovePo(po)}
                              className="px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white rounded font-medium cursor-pointer"
                            >
                              Accept PO
                            </button>
                          ) : (
                            <span className="px-2 py-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded">
                              Awaiting Manager
                            </span>
                          )
                        )}
                        {canEdit && (po.status === 'Approved' || po.status === 'Partially Received') && (
                          <button
                            type="button"
                            onClick={() => navigate('grn', { preselectedPoId: po.id })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#16A34A] text-white rounded font-medium cursor-pointer"
                          >
                            <PackageCheck className="w-3 h-3" />
                            Receive (GRN)
                          </button>
                        )}
                        {canEdit && po.status !== 'Received' && po.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(po)}
                            className="px-2.5 py-1 bg-white border border-[#E2E8F0] text-[#DC2626] rounded font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create PO Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Purchase Order"
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => handleCreate(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
              >
                Create PO &amp; Send to Manager
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleCreate(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
                >
                  Submit for Approval
                </button>
                <button
                  type="button"
                  onClick={() => handleCreate(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                >
                  Create &amp; Approve PO
                </button>
              </>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {isAdmin && (
            <div className="px-3 py-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
              Admin-created Purchase Orders are sent to <strong>Inventory Manager</strong> for acceptance before fetching into GRN.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Supplier *</label>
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
                Purchase Price List
              </label>
              <select
                value={selectedPriceListId}
                onChange={(e) => handlePriceListChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                <option value="">Standard Cost Price</option>
                {applicablePurchasePriceLists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name} ({pl.pricingScheme === 'Volume Pricing' ? 'Volume' : pl.pricingMethod})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Order Date</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Expected Delivery
              </label>
              <input
                type="date"
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-[#1E293B]">Purchase Items</span>
                <span className="ml-2 text-[11px] text-[#64748B]">
                  Send a product to multiple warehouses using Split Across Warehouses or + Warehouse per row
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {pendingSyncedToAdd.length > 0 && (
                  <button
                    type="button"
                    onClick={addPendingSyncedProductsToLines}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/60 rounded cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Synced Products ({pendingSyncedToAdd.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleSplitPanel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/60 rounded cursor-pointer"
                >
                  <Warehouse className="w-3.5 h-3.5" />
                  {splitPanelOpen ? 'Close Multi-Warehouse Split' : 'Split Across Warehouses'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLines((prev) => [
                      ...prev,
                      {
                        productId: '',
                        warehouseId: '',
                        orderedQty: '0',
                        unitCost: '0',
                        taxPercent: '18',
                      },
                    ]);
                  }}
                  className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
                >
                  + Add Product Line
                </button>
              </div>
            </div>

            {splitPanelOpen && (
              <div className="bg-[#F0FDFA] border border-[#CCFBF1] rounded-lg p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 min-w-[220px]">
                    <label className="block text-[11px] font-semibold text-[#133A3A] mb-1">
                      Product to Allocate Across Warehouses *
                    </label>
                    <AppSelect
                      value={splitProductId}
                      onChange={(val) => initSplitPanelForProduct(val, lines)}
                      size="sm"
                      placeholder="Select product"
                      options={trackedGoods.map((p) => ({
                        value: p.id,
                        label: `${p.name} (${p.sku})`,
                      }))}
                    />
                  </div>
                  <div className="w-28">
                    <label className="block text-[11px] font-semibold text-[#133A3A] mb-1">
                      Tax %
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={splitTaxPercent}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                          setSplitTaxPercent(raw);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CCFBF1] rounded-md"
                    />
                  </div>
                  <div className="text-xs text-[#0F766E] font-medium tabular-nums">
                    Total Selected:{' '}
                    <span className="font-mono font-bold text-[#133A3A]">
                      {activeWarehouses.reduce(
                        (sum, wh) =>
                          sum +
                          (splitAllocations[wh.id]?.selected
                            ? Math.max(0, Number(splitAllocations[wh.id]?.qty) || 0)
                            : 0),
                        0
                      )}
                    </span>{' '}
                    qty
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {activeWarehouses.map((wh) => {
                    const entry = splitAllocations[wh.id] || { selected: false, qty: '0' };
                    return (
                      <div
                        key={wh.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border transition-colors ${
                          entry.selected
                            ? 'bg-white border-[#0F766E]'
                            : 'bg-white/70 border-[#E2E8F0]'
                        }`}
                      >
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={entry.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSplitAllocations((prev) => ({
                                ...prev,
                                [wh.id]: {
                                  selected: checked,
                                  qty: checked && (Number(entry.qty) || 0) === 0 ? '1' : entry.qty,
                                },
                              }));
                            }}
                            className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                          />
                          <span className="text-xs font-medium text-[#1E293B] truncate">
                            {wh.name}
                          </span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="Qty"
                          value={entry.qty}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '' || /^\d+$/.test(raw)) {
                              const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                              const num = Number(clean) || 0;
                              setSplitAllocations((prev) => ({
                                ...prev,
                                [wh.id]: {
                                  selected: num > 0 ? true : entry.selected,
                                  qty: clean,
                                },
                              }));
                            }
                          }}
                          className="w-20 px-2 py-1 text-right text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSplitPanelOpen(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={applySplitToLines}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Apply Warehouses to PO
                  </button>
                </div>
              </div>
            )}

            <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-2.5 py-2">Product</th>
                    <th className="px-2.5 py-2">Destination Warehouse</th>
                    <th className="px-2.5 py-2 text-right">Qty</th>
                    <th className="px-2.5 py-2 text-right">Unit Cost</th>
                    <th className="px-2.5 py-2 text-right">Tax %</th>
                    <th className="px-2.5 py-2 text-right">Line Total</th>
                    <th className="px-2 py-2 text-right">Split / Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {lines.map((line, idx) => {
                    const qtyNum = Math.max(0, Number(line.orderedQty) || 0);
                    const costNum = Math.max(0, Number(line.unitCost) || 0);
                    const taxNum = Math.max(0, Number(line.taxPercent) || 0);
                    const lineTotal = qtyNum * costNum * (1 + taxNum / 100);
                    return (
                      <tr key={idx}>
                        <td className="px-2 py-2">
                          <AppSelect
                            value={line.productId}
                            onChange={(val) => {
                              const next = [...lines];
                              next[idx].productId = val;
                              next[idx].unitCost = String(
                                resolveLineUnitCost(
                                  val,
                                  Number(next[idx].orderedQty) || 1,
                                  selectedPriceListId
                                )
                              );
                              setLines(next);
                            }}
                            size="sm"
                            placeholder="Select product"
                            className="w-48"
                            options={trackedGoods.map((p) => ({
                              value: p.id,
                              label: `${p.name} (${p.sku})`,
                            }))}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <AppSelect
                            value={line.warehouseId}
                            onChange={(val) => {
                              const next = [...lines];
                              next[idx].warehouseId = val;
                              setLines(next);
                            }}
                            size="sm"
                            placeholder="Select warehouse"
                            className="w-40"
                            options={activeWarehouses.map((w) => ({
                              value: w.id,
                              label: w.name,
                            }))}
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={line.orderedQty}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d+$/.test(raw)) {
                                const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                const next = [...lines];
                                next[idx].orderedQty = clean;
                                if (selectedPriceListId) {
                                  next[idx].unitCost = String(
                                    resolveLineUnitCost(
                                      next[idx].productId,
                                      Number(clean) || 1,
                                      selectedPriceListId
                                    )
                                  );
                                }
                                setLines(next);
                              }
                            }}
                            onBlur={() => {
                              if (line.orderedQty === '') {
                                const next = [...lines];
                                next[idx].orderedQty = '0';
                                setLines(next);
                              }
                            }}
                            className="w-20 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={line.unitCost}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                                const next = [...lines];
                                next[idx].unitCost = raw;
                                setLines(next);
                              }
                            }}
                            onBlur={() => {
                              if (line.unitCost === '') {
                                const next = [...lines];
                                next[idx].unitCost = '0';
                                setLines(next);
                              }
                            }}
                            className="w-24 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={line.taxPercent}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                                const next = [...lines];
                                next[idx].taxPercent = raw;
                                setLines(next);
                              }
                            }}
                            onBlur={() => {
                              if (line.taxPercent === '') {
                                const next = [...lines];
                                next[idx].taxPercent = '0';
                                setLines(next);
                              }
                            }}
                            className="w-16 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-semibold">
                          {formatCurrency(lineTotal, currency)}
                        </td>
                        <td className="px-2 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {line.productId && activeWarehouses.length > 1 && (
                              <button
                                type="button"
                                onClick={() => addAnotherWarehouseForLine(idx)}
                                title="Add another warehouse for this product"
                                className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/60 rounded cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Warehouse
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                              title="Remove line"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-4">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">PO Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div className="w-full sm:w-64 p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-1 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Subtotal</span>
                <span className="font-mono">{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Tax</span>
                <span className="font-mono">{formatCurrency(totals.taxTotal, currency)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0] font-bold text-sm">
                <span>Grand Total</span>
                <span className="font-mono">{formatCurrency(totals.grandTotal, currency)}</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* View PO Modal */}
      <Modal
        open={Boolean(viewPo)}
        onClose={() => setViewPo(null)}
        title={viewPo ? `Purchase Order ${viewPo.poNumber}` : ''}
        subtitle={
          viewPo
            ? `${state.suppliers.find((s) => s.id === viewPo.supplierId)?.name ?? ''} · Ordered ${formatDate(viewPo.orderDate)}`
            : undefined
        }
        size="lg"
      >
        {viewPo && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge label={viewPo.status} />
                {viewPo.priceListName && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                    Price List: {viewPo.priceListName}
                  </span>
                )}
              </div>
              <span className="font-mono font-bold text-sm">
                {formatCurrency(viewPo.grandTotal, currency)}
              </span>
            </div>
            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Warehouse</th>
                    <th className="px-3 py-2 text-right">Ordered</th>
                    <th className="px-3 py-2 text-right">Accepted</th>
                    <th className="px-3 py-2 text-right">Damaged</th>
                    <th className="px-3 py-2 text-right">Unit Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {viewPo.lines.map((l) => {
                    const p = state.products.find((prod) => prod.id === l.productId);
                    const w = state.warehouses.find((wh) => wh.id === l.warehouseId);
                    return (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-medium">
                          {p?.name}{' '}
                          {p?.sku && (
                            <span className="font-mono text-[#64748B]">({p.sku})</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[#64748B]">{w?.name}</td>
                        <td className="px-3 py-2 text-right">{l.orderedQty}</td>
                        <td className="px-3 py-2 text-right text-[#16A34A]">
                          {l.receivedAcceptedQty}
                        </td>
                        <td className="px-3 py-2 text-right text-[#DC2626]">{l.damagedQty}</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatCurrency(l.unitCost, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && handleCancelPo(cancelTarget)}
        title="Cancel Purchase Order"
        message={`Cancel ${cancelTarget?.poNumber}?`}
        confirmLabel="Cancel PO"
      />
    </div>
  );
};
