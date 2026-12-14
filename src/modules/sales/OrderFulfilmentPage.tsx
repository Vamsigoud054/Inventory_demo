import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ClipboardCheck,
  Package,
  PackageCheck,
  Play,
  Save,
  Truck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import {
  deliverSalesOrder,
  dispatchSalesOrder,
  getWarehouseBalance,
  packSalesOrder,
  recordPickingSalesOrder,
  startPickingSalesOrder,
} from '../../services/inventoryEngine';
import { SalesOrder } from '../../types/inventory';
import {
  formatDate,
  formatDateTime,
  generateId,
  generateSequenceNumber,
  todayIsoDate,
} from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';

type QueueTab = 'pending' | 'dispatched';

function isFulfilmentActionable(o: SalesOrder): boolean {
  return (
    o.status === 'Confirmed' ||
    o.status === 'Picking' ||
    o.status === 'Packed' ||
    o.status === 'Partially Dispatched' ||
    o.status === 'Partially Fulfilled'
  );
}

function isDispatchedOrDelivered(o: SalesOrder): boolean {
  return o.status === 'Dispatched' || o.status === 'Delivered' || o.status === 'Fulfilled';
}

export const OrderFulfilmentPage: React.FC = () => {
  const { state, user, routeContext, setAppState, navigate, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');

  const pendingOrders = useMemo(
    () => state.salesOrders.filter(isFulfilmentActionable),
    [state.salesOrders]
  );
  const completedOrders = useMemo(
    () => state.salesOrders.filter(isDispatchedOrDelivered),
    [state.salesOrders]
  );

  const initialTab: QueueTab = useMemo(() => {
    if (routeContext.selectedSalesOrderId) {
      const target = state.salesOrders.find((o) => o.id === routeContext.selectedSalesOrderId);
      if (target && isDispatchedOrDelivered(target)) return 'dispatched';
    }
    return 'pending';
  }, [routeContext.selectedSalesOrderId, state.salesOrders]);

  const [queueTab, setQueueTab] = useState<QueueTab>(initialTab);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    routeContext.selectedSalesOrderId || pendingOrders[0]?.id || completedOrders[0]?.id || ''
  );

  const [pickedQtys, setPickedQtys] = useState<Record<string, string>>({});
  const [packageCount, setPackageCount] = useState('1');
  const [packingRemarks, setPackingRemarks] = useState('');
  const [packingVerified, setPackingVerified] = useState(false);

  const [dispatchDate, setDispatchDate] = useState(todayIsoDate());
  const [courierName, setCourierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [dispatchRemarks, setDispatchRemarks] = useState('');
  const [dispatchQtys, setDispatchQtys] = useState<Record<string, string>>({});
  const [deliveryRemarks, setDeliveryRemarks] = useState('');

  useEffect(() => {
    if (routeContext.selectedSalesOrderId) {
      const target = state.salesOrders.find((o) => o.id === routeContext.selectedSalesOrderId);
      setSelectedOrderId(routeContext.selectedSalesOrderId);
      if (target && isDispatchedOrDelivered(target)) {
        setQueueTab('dispatched');
      } else if (target && isFulfilmentActionable(target)) {
        setQueueTab('pending');
      }
    }
  }, [routeContext.selectedSalesOrderId, state.salesOrders]);

  const visibleQueue = queueTab === 'pending' ? pendingOrders : completedOrders;

  useEffect(() => {
    if (!selectedOrderId || !state.salesOrders.some((o) => o.id === selectedOrderId)) {
      const fallback = visibleQueue[0]?.id || pendingOrders[0]?.id || completedOrders[0]?.id || '';
      if (fallback) setSelectedOrderId(fallback);
    }
  }, [selectedOrderId, visibleQueue, pendingOrders, completedOrders, state.salesOrders]);

  const order = useMemo(
    () => state.salesOrders.find((o) => o.id === selectedOrderId) || null,
    [state.salesOrders, selectedOrderId]
  );

  useEffect(() => {
    if (!order) return;
    const initPick: Record<string, string> = {};
    const initDispatch: Record<string, string> = {};
    for (const l of order.lines) {
      const outstanding = Math.max(0, l.quantity - l.dispatchedQty);
      initPick[l.id] = String(l.pickedQty ?? 0);
      const maxDispatchable = Math.min(outstanding, l.reservedQty > 0 ? l.reservedQty : outstanding);
      initDispatch[l.id] = String(maxDispatchable);
    }
    setPickedQtys(initPick);
    setDispatchQtys(initDispatch);
    setPackageCount(String(order.packageCount ?? 1));
    setPackingRemarks(order.packingRemarks ?? '');
    setPackingVerified(order.status === 'Packed' || order.fulfilmentStage === 'Packed');
    setDispatchDate(todayIsoDate());
    setCourierName(order.carrierName ?? '');
    setTrackingNumber(order.trackingNumber ?? '');
    setDispatchRemarks('');
    setDeliveryRemarks('');
  }, [order]);

  const customer = useMemo(
    () => (order ? state.customers.find((c) => c.id === order.customerId) : undefined),
    [state.customers, order]
  );

  const primaryWarehouse = useMemo(() => {
    if (!order) return undefined;
    const whId = order.warehouseId || order.lines[0]?.warehouseId;
    return state.warehouses.find((w) => w.id === whId);
  }, [order, state.warehouses]);

  const nextDispatchNumber = useMemo(() => {
    const count =
      (state.salesDispatches ?? []).length ||
      state.salesOrders.reduce((s, o) => s + (o.dispatches?.length ?? 0), 0);
    return generateSequenceNumber('DSP', count);
  }, [state.salesDispatches, state.salesOrders]);

  const orderDispatches = useMemo(() => {
    if (!order) return [];
    if (order.dispatches && order.dispatches.length > 0) return order.dispatches;
    return (state.salesDispatches ?? []).filter((d) => d.salesOrderId === order.id);
  }, [order, state.salesDispatches]);

  const stage = order?.fulfilmentStage || 'Pending Pick';
  const isPickingCompleted =
    Boolean(order?.pickedAt) ||
    stage === 'Picked' ||
    stage === 'Packed' ||
    stage === 'Dispatched' ||
    order?.status === 'Packed' ||
    order?.status === 'Dispatched' ||
    order?.status === 'Delivered';
  const isPacked =
    order?.status === 'Packed' ||
    stage === 'Packed' ||
    order?.status === 'Dispatched' ||
    order?.status === 'Delivered';
  const isFullyDispatched =
    order?.status === 'Dispatched' ||
    order?.status === 'Delivered' ||
    order?.status === 'Fulfilled';
  const canProcessFulfilment = Boolean(order && isFulfilmentActionable(order));

  const handleStartPicking = () => {
    if (!order) return;
    const res = startPickingSalesOrder(state, order.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not start picking.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Picking started.', 'success');
  };

  const handlePickAllRemaining = () => {
    if (!order) return;
    const next: Record<string, string> = {};
    for (const l of order.lines) {
      next[l.id] = String(Math.max(0, l.quantity - l.dispatchedQty));
    }
    setPickedQtys(next);
  };

  const handleRecordPicking = (complete: boolean) => {
    if (!order) return;
    const numericPicks: Record<string, number> = {};
    for (const l of order.lines) {
      const outstanding = Math.max(0, l.quantity - l.dispatchedQty);
      const raw = Number(pickedQtys[l.id]);
      if (!Number.isFinite(raw) || raw < 0) {
        showToast('Picked quantity cannot be negative.', 'error');
        return;
      }
      if (raw > outstanding) {
        const prod = state.products.find((p) => p.id === l.productId);
        showToast(
          `Picked quantity for ${prod?.name ?? 'item'} (${raw}) cannot exceed remaining order quantity (${outstanding}).`,
          'error'
        );
        return;
      }
      numericPicks[l.id] = raw;
    }

    const res = recordPickingSalesOrder(
      state,
      order.id,
      numericPicks,
      complete,
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not save picking.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Picking saved.', 'success');
  };

  const handleConfirmPacking = () => {
    if (!order) return;
    if (!packingVerified) {
      showToast('Please verify picked quantities before confirming packing.', 'warning');
      return;
    }
    const res = packSalesOrder(
      state,
      order.id,
      {
        packageCount: Math.max(1, Number(packageCount) || 1),
        carrierName: courierName,
        trackingNumber,
        remarks: packingRemarks,
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not confirm packing.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order packed.', 'success');
  };

  const handleDispatch = () => {
    if (!order) return;
    const numericQtys: Record<string, number> = {};
    for (const l of order.lines) {
      const outstanding = Math.max(0, l.quantity - l.dispatchedQty);
      const val = Number(dispatchQtys[l.id]);
      if (!Number.isFinite(val) || val < 0) {
        showToast('Dispatch quantity cannot be negative.', 'error');
        return;
      }
      if (val > outstanding) {
        showToast(`Dispatch quantity (${val}) exceeds remaining quantity (${outstanding}).`, 'error');
        return;
      }
      numericQtys[l.id] = val;
    }

    const res = dispatchSalesOrder(
      state,
      order.id,
      {
        dispatchQuantities: numericQtys,
        dispatchDate,
        warehouseId: primaryWarehouse?.id,
        courierName,
        trackingNumber,
        remarks: dispatchRemarks,
        idempotencyKey: generateId('DSP-KEY'),
      },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Dispatch failed.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Sales order dispatched.', 'success');
  };

  const handleMarkDelivered = () => {
    if (!order) return;
    const res = deliverSalesOrder(
      state,
      order.id,
      user?.name ?? 'Demo User',
      deliveryRemarks
    );
    if (!res.ok) {
      showToast(res.error || 'Could not mark order as delivered.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order marked as Delivered.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Order Fulfilment</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Execute three-stage warehouse picking, packing verification, and courier dispatch
          </p>
        </div>
        {!canEdit && (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Queue */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden self-start">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setQueueTab('pending')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                  queueTab === 'pending'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Active ({pendingOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueTab('dispatched')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                  queueTab === 'dispatched'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Dispatched ({completedOrders.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigate('sales-order-list')}
              className="text-[11px] font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              All Orders
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0] max-h-[580px] overflow-y-auto">
            {visibleQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B] space-y-2">
                <Package className="w-7 h-7 mx-auto text-slate-300" />
                <p className="font-medium text-[#1E293B]">
                  {queueTab === 'pending' ? 'No pending fulfilments' : 'No dispatched orders yet'}
                </p>
                <p className="text-[11px]">
                  {queueTab === 'pending'
                    ? 'Confirm a Draft sales order to begin warehouse picking.'
                    : 'Completed dispatches will appear here for delivery confirmation.'}
                </p>
              </div>
            ) : (
              visibleQueue.map((so) => {
                const cust = state.customers.find((c) => c.id === so.customerId);
                const ordered = so.lines.reduce((s, l) => s + l.quantity, 0);
                const dispatched = so.lines.reduce((s, l) => s + l.dispatchedQty, 0);
                const selected = so.id === order?.id;
                return (
                  <button
                    key={so.id}
                    type="button"
                    onClick={() => setSelectedOrderId(so.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      selected ? 'bg-[#F0FDFA] border-l-4 border-l-[#0F766E]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#1E293B]">
                        {so.orderNumber}
                      </span>
                      <StatusBadge label={so.status} />
                    </div>
                    <p className="text-xs font-medium text-[#1E293B] mt-1 truncate">
                      {cust?.companyName ?? 'Customer'}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-[#64748B] mt-1 tabular-nums">
                      <span>Stage: {so.fulfilmentStage || 'Pending Pick'}</span>
                      <span>
                        {dispatched}/{ordered} dispatched
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Workspace: A. Picking -> B. Packing -> C. Dispatch */}
        <div className="lg:col-span-8 space-y-4">
          {!order ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-12 text-center space-y-3">
              <Truck className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-[#1E293B]">Select a sales order to fulfil</p>
              <p className="text-xs text-[#64748B]">
                Choose a Confirmed, Picking, Packed, or Partially Dispatched order from the queue.
              </p>
            </div>
          ) : (
            <>
              {/* Selected Order Header + 3-Stage Stepper */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-base font-mono font-bold text-[#1E293B]">
                        {order.orderNumber}
                      </span>
                      <StatusBadge label={order.status} />
                      {primaryWarehouse && (
                        <span className="text-[11px] text-[#64748B] bg-slate-100 px-2 py-0.5 rounded border border-[#E2E8F0]">
                          {primaryWarehouse.name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {customer?.companyName ?? 'Customer'} · Expected Delivery:{' '}
                      {formatDate(order.expectedShipmentDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('sales-order-details', { selectedSalesOrderId: order.id })
                    }
                    className="px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded-md cursor-pointer"
                  >
                    View Order Details
                  </button>
                </div>

                {/* Progress Stages */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div
                    className={`p-3 rounded-md border text-xs ${
                      isPickingCompleted
                        ? 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]'
                        : order.status === 'Picking'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ClipboardCheck className="w-4 h-4" />
                      A. Picking
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {order.pickedAt
                        ? `Completed by ${order.pickedBy}`
                        : order.pickingStartedAt
                        ? `Started by ${order.pickingStartedBy}`
                        : 'Pending warehouse pick'}
                    </p>
                  </div>
                  <div
                    className={`p-3 rounded-md border text-xs ${
                      isPacked
                        ? 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Box className="w-4 h-4" />
                      B. Packing
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {order.packedAt
                        ? `${order.packageCount ?? 1} pkg(s) verified`
                        : 'Verify & confirm packing'}
                    </p>
                  </div>
                  <div
                    className={`p-3 rounded-md border text-xs ${
                      isFullyDispatched
                        ? 'bg-[#16A34A]/10 border-[#16A34A]/30 text-[#15803D]'
                        : order.status === 'Partially Dispatched'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Truck className="w-4 h-4" />
                      C. Dispatch
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {order.status === 'Delivered'
                        ? `Delivered ${order.deliveredAt ? formatDate(order.deliveredAt) : ''}`
                        : isFullyDispatched
                        ? 'Fully dispatched'
                        : order.status === 'Partially Dispatched'
                        ? `${orderDispatches.length} partial dispatch(es)`
                        : 'Deduct stock & ship'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Stage A: Picking */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1E293B]">
                      Stage A: Picking
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Record picked quantities per SKU (cannot exceed outstanding order quantity)
                    </p>
                  </div>
                  {canEdit && canProcessFulfilment && (
                    <div className="flex flex-wrap items-center gap-2">
                      {(order.status === 'Confirmed' || order.status === 'Partially Dispatched') && (
                        <button
                          type="button"
                          onClick={handleStartPicking}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/60 rounded-md cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Start Picking
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handlePickAllRemaining}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
                      >
                        Pick All Remaining
                      </button>
                      {(order.status === 'Confirmed' ||
                        order.status === 'Picking' ||
                        order.status === 'Partially Dispatched' ||
                        order.status === 'Partially Fulfilled') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRecordPicking(false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            Save Pick
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRecordPicking(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Complete Picking
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Sales Order #</th>
                        <th className="px-3 py-2">Product / SKU</th>
                        <th className="px-3 py-2">Warehouse</th>
                        <th className="px-3 py-2 text-right">Required Qty</th>
                        <th className="px-3 py-2 text-right">Picked Qty</th>
                        <th className="px-3 py-2 text-right">Remaining Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                      {order.lines.map((l) => {
                        const prod = state.products.find((p) => p.id === l.productId);
                        const wh = state.warehouses.find((w) => w.id === l.warehouseId);
                        const requiredQty = Math.max(0, l.quantity - l.dispatchedQty);
                        const pickedVal = Number(pickedQtys[l.id] ?? l.pickedQty ?? 0);
                        const remainingToPick = Math.max(
                          0,
                          requiredQty - (Number.isFinite(pickedVal) ? pickedVal : 0)
                        );
                        const canEditPick =
                          canEdit &&
                          canProcessFulfilment &&
                          order.status !== 'Packed' &&
                          requiredQty > 0;

                        return (
                          <tr key={l.id}>
                            <td className="px-3 py-2 font-mono text-[#64748B]">
                              {order.orderNumber}
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-medium text-[#1E293B]">{prod?.name}</span>
                              <span className="block text-[10px] font-mono text-[#64748B]">
                                {prod?.sku}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[#64748B]">{wh?.name}</td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-[#1E293B]">
                              {requiredQty}
                              {l.dispatchedQty > 0 && (
                                <span className="block text-[10px] font-normal text-[#64748B]">
                                  of {l.quantity} ordered
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min="0"
                                max={requiredQty}
                                disabled={!canEditPick}
                                value={pickedQtys[l.id] ?? String(l.pickedQty ?? 0)}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '' || /^\d+$/.test(raw)) {
                                    const clean =
                                      raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                    setPickedQtys((prev) => ({ ...prev, [l.id]: clean }));
                                  }
                                }}
                                onBlur={() => {
                                  const num = Number(pickedQtys[l.id]);
                                  const clamped =
                                    pickedQtys[l.id] === '' || !Number.isFinite(num)
                                      ? '0'
                                      : String(Math.max(0, Math.min(requiredQty, num)));
                                  setPickedQtys((prev) => ({ ...prev, [l.id]: clamped }));
                                }}
                                className="w-20 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded disabled:opacity-60"
                              />
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[#F59E0B] font-semibold">
                              {remainingToPick}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {order.pickedAt && (
                  <p className="text-[11px] text-[#0F766E]">
                    Picking completed by {order.pickedBy} on {formatDateTime(order.pickedAt)}
                  </p>
                )}
              </div>

              {/* Stage B: Packing */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1E293B]">
                      Stage B: Packing Verification
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Verify picked quantities, record box count and packing remarks, and update status to Packed
                    </p>
                  </div>
                  {canEdit && canProcessFulfilment && (
                    <button
                      type="button"
                      onClick={handleConfirmPacking}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                        isPacked
                          ? 'bg-slate-100 text-[#0F766E] border border-[#0F766E]/30'
                          : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                      {isPacked ? 'Update Packing Details' : 'Confirm Packing (Mark Packed)'}
                    </button>
                  )}
                </div>

                {/* Picked items verification summary */}
                <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
                  <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                    Picked Quantities to Verify
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {order.lines.map((l) => {
                      const prod = state.products.find((p) => p.id === l.productId);
                      const required = Math.max(0, l.quantity - l.dispatchedQty);
                      const pickedNow = l.pickedQty && l.pickedQty > 0 ? l.pickedQty : required;
                      return (
                        <div
                          key={l.id}
                          className="flex items-center justify-between bg-white px-3 py-2 rounded border border-[#E2E8F0]"
                        >
                          <span className="font-medium text-[#1E293B] truncate pr-2">
                            {prod?.name}
                          </span>
                          <span className="font-mono font-semibold text-[#0F766E] shrink-0">
                            {pickedNow} / {required}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-xs font-medium text-[#1E293B] cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit || !canProcessFulfilment}
                      checked={packingVerified}
                      onChange={(e) => setPackingVerified(e.target.checked)}
                      className="rounded cursor-pointer"
                    />
                    Verified picked items &amp; quantities match packing slip
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Number of Packages
                    </label>
                    <input
                      type="number"
                      min="1"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={packageCount}
                      onChange={(e) => setPackageCount(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Packing Remarks
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={packingRemarks}
                      onChange={(e) => setPackingRemarks(e.target.value)}
                      placeholder="Fragile handling, bubble wrap, box dimensions, seal notes..."
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                </div>
                {order.packedAt && (
                  <p className="text-[11px] text-[#0F766E]">
                    Packed by {order.packedBy} on {formatDateTime(order.packedAt)}
                    {order.packingRemarks ? ` · Remarks: ${order.packingRemarks}` : ''}
                  </p>
                )}
              </div>

              {/* Stage C: Dispatch */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1E293B]">
                      Stage C: Dispatch
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Deducts physical stock, consumes reserved quantity, creates Stock Outward &amp; Ledger entries
                    </p>
                  </div>
                  {canEdit && canProcessFulfilment && (
                    <button
                      type="button"
                      onClick={handleDispatch}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Confirm &amp; Dispatch
                    </button>
                  )}
                </div>

                {/* Dispatch Header Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Dispatch Number
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={nextDispatchNumber}
                      className="w-full px-3 py-2 bg-slate-100 border border-[#E2E8F0] rounded-md font-mono font-semibold text-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Sales Order #
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={order.orderNumber}
                      className="w-full px-3 py-2 bg-slate-100 border border-[#E2E8F0] rounded-md font-mono text-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Warehouse
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={primaryWarehouse?.name ?? '—'}
                      className="w-full px-3 py-2 bg-slate-100 border border-[#E2E8F0] rounded-md text-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Dispatch Date
                    </label>
                    <input
                      type="date"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={dispatchDate}
                      onChange={(e) => setDispatchDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Courier Name
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={courierName}
                      onChange={(e) => setCourierName(e.target.value)}
                      placeholder="BlueDart, Delhivery..."
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Tracking Number
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="AWB / Docket Tracking Number"
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#1E293B] mb-1">
                      Dispatch Remarks
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit || !canProcessFulfilment}
                      value={dispatchRemarks}
                      onChange={(e) => setDispatchRemarks(e.target.value)}
                      placeholder="Gate pass, driver contact, or partial dispatch note"
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                </div>

                {/* Product Dispatch Quantities */}
                <div className="space-y-2">
                  {order.lines.map((l) => {
                    const prod = state.products.find((p) => p.id === l.productId);
                    const wh = state.warehouses.find((w) => w.id === l.warehouseId);
                    const remaining = Math.max(0, l.quantity - l.dispatchedQty);
                    const bal = prod?.trackInventory
                      ? getWarehouseBalance(state, l.productId, l.warehouseId)
                      : null;
                    const maxAllowed = prod?.trackInventory
                      ? Math.min(remaining, l.reservedQty)
                      : remaining;
                    return (
                      <div
                        key={l.id}
                        className="p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#1E293B]">
                            {prod?.name}{' '}
                            <span className="font-mono text-[11px] font-normal text-[#64748B]">
                              ({prod?.sku})
                            </span>
                          </p>
                          <p className="text-[#64748B] font-mono text-[11px]">
                            {wh?.name} · Ordered: {l.quantity} · Reserved: {l.reservedQty} ·
                            Dispatched: {l.dispatchedQty} · Remaining: {remaining}
                            {bal ? ` · Physical: ${bal.physicalQty}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#64748B]">Dispatch Qty</span>
                          <input
                            type="number"
                            min="0"
                            max={maxAllowed}
                            disabled={!canEdit || remaining === 0 || !canProcessFulfilment}
                            value={dispatchQtys[l.id] ?? String(maxAllowed)}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d+$/.test(raw)) {
                                const clean =
                                  raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                setDispatchQtys((prev) => ({ ...prev, [l.id]: clean }));
                              }
                            }}
                            onBlur={() => {
                              const current = dispatchQtys[l.id];
                              if (current === '' || Number(current) > maxAllowed) {
                                const clamped =
                                  current === ''
                                    ? '0'
                                    : String(
                                        Math.max(0, Math.min(maxAllowed, Number(current) || 0))
                                      );
                                setDispatchQtys((prev) => ({ ...prev, [l.id]: clamped }));
                              }
                            }}
                            className="w-24 px-2.5 py-1.5 text-right font-mono bg-white border border-[#E2E8F0] rounded-md disabled:opacity-60"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mark Delivered Section when Dispatched */}
                {canEdit && (order.status === 'Dispatched' || order.status === 'Fulfilled') && (
                  <div className="p-4 rounded-md bg-[#F0FDFA] border border-[#CCFBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex-1 space-y-1">
                      <p className="font-semibold text-[#0F766E]">
                        Order Fully Dispatched — Confirm Customer Delivery
                      </p>
                      <input
                        type="text"
                        value={deliveryRemarks}
                        onChange={(e) => setDeliveryRemarks(e.target.value)}
                        placeholder="Delivery POD remarks (optional)..."
                        className="w-full px-3 py-1.5 bg-white border border-[#CCFBF1] rounded text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleMarkDelivered}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer shrink-0"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Mark as Delivered
                    </button>
                  </div>
                )}

                {/* Recorded Dispatches History for this Order */}
                {orderDispatches.length > 0 && (
                  <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
                    <p className="text-xs font-semibold text-[#1E293B]">
                      Recorded Dispatches ({orderDispatches.length})
                    </p>
                    <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                          <tr>
                            <th className="px-3 py-2">Dispatch #</th>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Courier / Tracking</th>
                            <th className="px-3 py-2 text-right">Units</th>
                            <th className="px-3 py-2">Dispatched By</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                          {orderDispatches.map((d) => {
                            const qty = d.lines.reduce((s, l) => s + l.dispatchedQty, 0);
                            return (
                              <tr key={d.id}>
                                <td className="px-3 py-2 font-mono font-semibold text-[#0F766E]">
                                  {d.dispatchNumber}
                                </td>
                                <td className="px-3 py-2 text-[#64748B]">
                                  {formatDate(d.dispatchDate)}
                                </td>
                                <td className="px-3 py-2 text-[#1E293B]">
                                  {d.courierName || '—'}
                                  {d.trackingNumber ? ` · ${d.trackingNumber}` : ''}
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold">
                                  {qty}
                                </td>
                                <td className="px-3 py-2 text-[#64748B]">{d.dispatchedBy}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
