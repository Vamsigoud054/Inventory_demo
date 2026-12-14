import React, { useMemo, useState } from 'react';
import { Eye, Plus, Search, Trash2, Truck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import {
  cancelSalesOrder,
  createSalesOrder,
  dispatchSalesOrder,
  getWarehouseBalance,
  reserveSalesOrder,
} from '../../services/inventoryEngine';
import { priceListService } from '../../services/priceListService';
import { SalesOrder } from '../../types/inventory';
import { formatCurrency, formatDate, todayIsoDate } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

interface DraftSoLine {
  productId: string;
  warehouseId: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxPercent: string;
}

export const SalesOrdersPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');
  const currency = state.organization.defaultCurrency;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [viewOrder, setViewOrder] = useState<SalesOrder | null>(null);
  const [dispatchOrder, setDispatchOrder] = useState<SalesOrder | null>(null);
  const [dispatchQtys, setDispatchQtys] = useState<Record<string, string>>({});
  const [cancelTarget, setCancelTarget] = useState<SalesOrder | null>(null);

  const activeProducts = useMemo(
    () => state.products.filter((p) => p.status === 'Active'),
    [state.products]
  );
  const activeWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );

  const [customerId, setCustomerId] = useState('');
  const [selectedPriceListId, setSelectedPriceListId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [expectedShipmentDate, setExpectedShipmentDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftSoLine[]>([]);

  const applicableSalesPriceLists = useMemo(
    () =>
      priceListService.fetchApplicablePriceLists(state, {
        organizationId: state.organization.id,
        type: 'Sales',
        asOfDate: orderDate,
      }),
    [state, orderDate]
  );

  const resolveLineUnitPrice = (
    prodId: string,
    qty: number,
    plId: string,
    asOf: string = orderDate
  ): number => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return 0;
    if (!plId) return prod.sellingPrice;
    const calc = priceListService.calculateProductPrice(state, {
      priceListId: plId,
      productId: prodId,
      quantity: Math.max(1, qty),
      asOfDate: asOf,
      organizationId: state.organization.id,
    });
    return calc.ok && calc.data ? calc.data.unitPrice : prod.sellingPrice;
  };

  const handlePriceListChange = (nextPlId: string) => {
    setSelectedPriceListId(nextPlId);
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        unitPrice: String(
          resolveLineUnitPrice(l.productId, Number(l.quantity) || 1, nextPlId)
        ),
      }))
    );
  };

  const handleCustomerChange = (nextCustId: string) => {
    setCustomerId(nextCustId);
    const cust = state.customers.find((c) => c.id === nextCustId);
    if (
      cust?.priceListId &&
      applicableSalesPriceLists.some((pl) => pl.id === cust.priceListId)
    ) {
      handlePriceListChange(cust.priceListId);
    }
  };

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.salesOrders.filter((so) => {
      if (statusFilter !== 'All' && so.status !== statusFilter) return false;
      if (q) {
        const cust = state.customers.find((c) => c.id === so.customerId);
        const hit =
          so.orderNumber.toLowerCase().includes(q) ||
          (cust?.companyName.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.salesOrders, state.customers, search, statusFilter]);

  const openCreate = () => {
    if (activeProducts.length === 0) {
      showToast('Add at least one active product in Product Catalogue before creating a sales order.', 'warning');
      return;
    }
    const today = todayIsoDate();
    setCustomerId('');
    setSelectedPriceListId('');
    setOrderDate(today);
    setExpectedShipmentDate(today);
    setNotes('');
    setLines([
      {
        productId: '',
        warehouseId: '',
        quantity: '0',
        unitPrice: '0',
        discountPercent: '0',
        taxPercent: '18',
      },
    ]);
    setCreateOpen(true);
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    for (const l of lines) {
      const qty = Math.max(0, Number(l.quantity) || 0);
      const price = Math.max(0, Number(l.unitPrice) || 0);
      const discPct = Math.max(0, Math.min(100, Number(l.discountPercent) || 0));
      const taxPct = Math.max(0, Number(l.taxPercent) || 0);
      const gross = qty * price;
      const disc = (gross * discPct) / 100;
      const taxable = gross - disc;
      const tax = (taxable * taxPct) / 100;
      subtotal += gross;
      discountTotal += disc;
      taxTotal += tax;
    }
    return {
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal: subtotal - discountTotal + taxTotal,
    };
  }, [lines]);

  const handleCreate = (confirmAndReserve: boolean) => {
    const appliedPl = selectedPriceListId
      ? applicableSalesPriceLists.find((pl) => pl.id === selectedPriceListId)
      : undefined;
    const res = createSalesOrder(
      state,
      {
        customerId,
        priceListId: appliedPl?.id,
        priceListName: appliedPl?.name,
        orderDate,
        expectedShipmentDate,
        notes,
        confirmAndReserve,
        lines: lines.map((l) => ({
          productId: l.productId,
          warehouseId: l.warehouseId,
          quantity: Math.max(0, Number(l.quantity) || 0),
          unitPrice: Math.max(0, Number(l.unitPrice) || 0),
          discountPercent: Math.max(0, Math.min(100, Number(l.discountPercent) || 0)),
          taxPercent: Math.max(0, Number(l.taxPercent) || 0),
        })),
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not create sales order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Sales order created.', 'success');
    setCreateOpen(false);
  };

  const handleReserve = (order: SalesOrder) => {
    const res = reserveSalesOrder(state, order.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not reserve stock.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Stock reserved.', 'success');
  };

  const openDispatch = (order: SalesOrder) => {
    const init: Record<string, string> = {};
    for (const l of order.lines) {
      init[l.id] = String(Math.max(0, l.quantity - l.dispatchedQty));
    }
    setDispatchQtys(init);
    setDispatchOrder(order);
  };

  const handleDispatch = () => {
    if (!dispatchOrder) return;
    const numericQtys: Record<string, number> = {};
    for (const l of dispatchOrder.lines) {
      const remaining = Math.max(0, l.quantity - l.dispatchedQty);
      const val = Number(dispatchQtys[l.id]);
      numericQtys[l.id] = Number.isFinite(val) ? Math.max(0, Math.min(remaining, val)) : remaining;
    }
    const res = dispatchSalesOrder(
      state,
      dispatchOrder.id,
      numericQtys,
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Dispatch failed.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Sales order dispatched.', 'success');
    setDispatchOrder(null);
  };

  const handleCancelOrder = (order: SalesOrder) => {
    const res = cancelSalesOrder(state, order.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not cancel order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order cancelled.', 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Sales Orders</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Create orders, verify warehouse availability, reserve stock, and execute partial or full dispatches
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Sales Order
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order # or customer company..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Order Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Partially Fulfilled">Partially Fulfilled</option>
          <option value="Fulfilled">Fulfilled</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {/* Sales Orders Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Order Date</th>
                <th className="px-4 py-3">Fulfillment</th>
                <th className="px-4 py-3 text-right">Total Value</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[#64748B]">
                    No sales orders found. Add products and create your first sales order.
                  </td>
                </tr>
              )}
              {filteredOrders.map((so) => {
                const cust = state.customers.find((c) => c.id === so.customerId);
                const orderedTotal = so.lines.reduce((s, l) => s + l.quantity, 0);
                const dispatchedTotal = so.lines.reduce((s, l) => s + l.dispatchedQty, 0);
                const reservedTotal = so.lines.reduce((s, l) => s + l.reservedQty, 0);
                return (
                  <tr key={so.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#1E293B]">
                      {so.orderNumber}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1E293B]">{cust?.companyName ?? 'Customer'}</p>
                      <p className="text-[11px] text-[#64748B]">{cust?.name}</p>
                    </td>
                    <td className="px-4 py-3 text-[#64748B] tabular-nums">
                      {formatDate(so.orderDate)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className="text-[#1E293B] font-medium">
                        {dispatchedTotal}/{orderedTotal} dispatched
                      </span>
                      {reservedTotal > 0 && (
                        <span className="block text-[11px] text-[#F59E0B]">
                          {reservedTotal} reserved
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#1E293B] tabular-nums">
                      {formatCurrency(so.grandTotal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={so.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewOrder(so)}
                          className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                          title="View Order"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && so.status === 'Draft' && (
                          <button
                            type="button"
                            onClick={() => handleReserve(so)}
                            className="px-2.5 py-1 bg-[#0F766E] text-white rounded font-medium cursor-pointer"
                          >
                            Confirm &amp; Reserve
                          </button>
                        )}
                        {canEdit && (so.status === 'Confirmed' || so.status === 'Partially Fulfilled') && (
                          <button
                            type="button"
                            onClick={() => openDispatch(so)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#16A34A] text-white rounded font-medium cursor-pointer"
                          >
                            <Truck className="w-3 h-3" />
                            Pick &amp; Dispatch
                          </button>
                        )}
                        {canEdit && so.status !== 'Fulfilled' && so.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(so)}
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

      {/* Create Sales Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Sales Order"
        subtitle="Confirming an order reserves available stock without deducting physical stock until dispatch."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleCreate(false)}
              className="px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => handleCreate(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Confirm &amp; Reserve Stock
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Customer *</label>
              <AppSelect
                value={customerId}
                onChange={handleCustomerChange}
                size="sm"
                placeholder="Select customer"
                options={state.customers.map((c) => ({
                  value: c.id,
                  label: `${c.displayName || c.companyName}${c.name && c.name !== (c.displayName || c.companyName) ? ` (${c.name})` : ''}`,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Price List
              </label>
              <select
                value={selectedPriceListId}
                onChange={(e) => handlePriceListChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                <option value="">Standard Selling Price</option>
                {applicableSalesPriceLists.map((pl) => (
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
                Expected Shipment
              </label>
              <input
                type="date"
                value={expectedShipmentDate}
                onChange={(e) => setExpectedShipmentDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1E293B]">Line Items</span>
              <button
                type="button"
                onClick={() => {
                  setLines((prev) => [
                    ...prev,
                    {
                      productId: '',
                      warehouseId: '',
                      quantity: '0',
                      unitPrice: '0',
                      discountPercent: '0',
                      taxPercent: '18',
                    },
                  ]);
                }}
                className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
              >
                + Add Line Item
              </button>
            </div>

            <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-2.5 py-2">Product</th>
                    <th className="px-2.5 py-2">Warehouse</th>
                    <th className="px-2.5 py-2 text-right">Avail</th>
                    <th className="px-2.5 py-2 text-right">Qty</th>
                    <th className="px-2.5 py-2 text-right">Price</th>
                    <th className="px-2.5 py-2 text-right">Disc %</th>
                    <th className="px-2.5 py-2 text-right">Tax %</th>
                    <th className="px-2.5 py-2 text-right">Line Total</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {lines.map((line, idx) => {
                    const prod = state.products.find((p) => p.id === line.productId);
                    const avail =
                      prod && line.warehouseId
                        ? prod.trackInventory
                          ? getWarehouseBalance(state, line.productId, line.warehouseId).availableQty
                          : null
                        : undefined;
                    const qtyNum = Math.max(0, Number(line.quantity) || 0);
                    const priceNum = Math.max(0, Number(line.unitPrice) || 0);
                    const discNum = Math.max(0, Math.min(100, Number(line.discountPercent) || 0));
                    const taxNum = Math.max(0, Number(line.taxPercent) || 0);
                    const gross = qtyNum * priceNum;
                    const net = gross * (1 - discNum / 100) * (1 + taxNum / 100);
                    return (
                      <tr key={idx}>
                        <td className="px-2 py-2">
                          <AppSelect
                            value={line.productId}
                            onChange={(val) => {
                              const next = [...lines];
                              next[idx].productId = val;
                              next[idx].unitPrice = String(
                                resolveLineUnitPrice(
                                  val,
                                  Number(next[idx].quantity) || 1,
                                  selectedPriceListId
                                )
                              );
                              setLines(next);
                            }}
                            size="sm"
                            placeholder="Select product"
                            className="w-48"
                            options={activeProducts.map((p) => ({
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
                        <td className="px-2 py-2 text-right font-mono">
                          {avail === undefined ? (
                            <span className="text-[#64748B]">—</span>
                          ) : avail === null ? (
                            'Service'
                          ) : (
                            <span className={avail < qtyNum ? 'text-[#DC2626] font-bold' : 'text-[#16A34A]'}>
                              {avail}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={line.quantity}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d+$/.test(raw)) {
                                const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                const next = [...lines];
                                next[idx].quantity = clean;
                                if (selectedPriceListId) {
                                  next[idx].unitPrice = String(
                                    resolveLineUnitPrice(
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
                              if (line.quantity === '') {
                                const next = [...lines];
                                next[idx].quantity = '0';
                                setLines(next);
                              }
                            }}
                            className="w-16 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={line.unitPrice}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                                const next = [...lines];
                                next[idx].unitPrice = raw;
                                setLines(next);
                              }
                            }}
                            onBlur={() => {
                              if (line.unitPrice === '') {
                                const next = [...lines];
                                next[idx].unitPrice = '0';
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
                            max="100"
                            step="any"
                            placeholder="0"
                            value={line.discountPercent}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                                const next = [...lines];
                                next[idx].discountPercent = raw;
                                setLines(next);
                              }
                            }}
                            onBlur={() => {
                              const val = Number(line.discountPercent);
                              const clamped =
                                line.discountPercent === ''
                                  ? '0'
                                  : String(Math.max(0, Math.min(100, Number.isFinite(val) ? val : 0)));
                              const next = [...lines];
                              next[idx].discountPercent = clamped;
                              setLines(next);
                            }}
                            className="w-14 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max="100"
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
                            className="w-14 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-semibold">
                          {formatCurrency(net, currency)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-[#64748B] hover:text-[#DC2626]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Order Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shipping instructions or PO reference"
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div className="w-full sm:w-64 p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-1 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Subtotal</span>
                <span className="font-mono">{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Discount</span>
                <span className="font-mono text-[#DC2626]">
                  -{formatCurrency(totals.discountTotal, currency)}
                </span>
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

      {/* Pick & Dispatch Modal */}
      <Modal
        open={Boolean(dispatchOrder)}
        onClose={() => setDispatchOrder(null)}
        title={dispatchOrder ? `Pick & Dispatch ${dispatchOrder.orderNumber}` : ''}
        subtitle="Deducts dispatched quantities from physical stock and releases corresponding reservations."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDispatchOrder(null)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDispatch}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-md"
            >
              Confirm Dispatch
            </button>
          </>
        }
      >
        {dispatchOrder && (
          <div className="space-y-3">
            {dispatchOrder.lines.map((l) => {
              const prod = state.products.find((p) => p.id === l.productId);
              const wh = state.warehouses.find((w) => w.id === l.warehouseId);
              const remaining = Math.max(0, l.quantity - l.dispatchedQty);
              return (
                <div
                  key={l.id}
                  className="p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#1E293B]">{prod?.name}</p>
                    <p className="text-[#64748B] font-mono">
                      {wh?.name} · Ordered: {l.quantity} · Dispatched: {l.dispatchedQty} · Remaining:{' '}
                      {remaining}
                    </p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={remaining}
                    disabled={remaining === 0}
                    placeholder="0"
                    value={dispatchQtys[l.id] ?? String(remaining)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                        setDispatchQtys((prev) => ({
                          ...prev,
                          [l.id]: clean,
                        }));
                      }
                    }}
                    onBlur={() => {
                      const current = dispatchQtys[l.id];
                      if (current === '' || Number(current) > remaining) {
                        const clamped =
                          current === ''
                            ? '0'
                            : String(Math.max(0, Math.min(remaining, Number(current) || 0)));
                        setDispatchQtys((prev) => ({ ...prev, [l.id]: clamped }));
                      }
                    }}
                    className="w-24 px-2.5 py-1.5 text-right font-mono bg-white border border-[#E2E8F0] rounded-md"
                  />
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* View Order Modal */}
      <Modal
        open={Boolean(viewOrder)}
        onClose={() => setViewOrder(null)}
        title={viewOrder ? `Sales Order ${viewOrder.orderNumber}` : ''}
        subtitle={
          viewOrder
            ? `${state.customers.find((c) => c.id === viewOrder.customerId)?.companyName ?? ''} · ${formatDate(viewOrder.orderDate)}`
            : undefined
        }
        size="lg"
      >
        {viewOrder && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge label={viewOrder.status} />
                {viewOrder.priceListName && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                    Price List: {viewOrder.priceListName}
                  </span>
                )}
              </div>
              <span className="font-mono font-bold text-sm text-[#1E293B]">
                Total: {formatCurrency(viewOrder.grandTotal, currency)}
              </span>
            </div>
            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Warehouse</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Reserved</th>
                    <th className="px-3 py-2 text-right">Dispatched</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {viewOrder.lines.map((l) => {
                    const p = state.products.find((prod) => prod.id === l.productId);
                    const w = state.warehouses.find((wh) => wh.id === l.warehouseId);
                    return (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-medium text-[#1E293B]">{p?.name}</td>
                        <td className="px-3 py-2 text-[#64748B]">{w?.name}</td>
                        <td className="px-3 py-2 text-right">{l.quantity}</td>
                        <td className="px-3 py-2 text-right text-[#F59E0B]">{l.reservedQty}</td>
                        <td className="px-3 py-2 text-right text-[#16A34A]">{l.dispatchedQty}</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatCurrency(l.unitPrice, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {viewOrder.notes && (
              <p className="text-[#64748B] bg-[#F8FAFC] p-3 rounded border border-[#E2E8F0]">
                Notes: {viewOrder.notes}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && handleCancelOrder(cancelTarget)}
        title="Cancel Sales Order"
        message={`Cancel ${cancelTarget?.orderNumber}? Any reserved inventory will be released back to available stock immediately.`}
        confirmLabel="Cancel Order"
      />
    </div>
  );
};
