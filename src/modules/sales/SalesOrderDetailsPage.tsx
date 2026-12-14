import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  PackageCheck,
  Printer,
  SearchCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import {
  cancelSalesOrder,
  deliverSalesOrder,
  getWarehouseBalance,
  recordSalesOrderAvailabilityCheck,
  reserveSalesOrder,
} from '../../services/inventoryEngine';
import { SalesOrder, SalesOrderHistoryEventType } from '../../types/inventory';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

interface TimelineStep {
  key: string;
  label: string;
  completed: boolean;
  timestamp?: string;
  actor?: string;
}

function buildOrderTimeline(order: SalesOrder): TimelineStep[] {
  const history = order.history ?? [];
  const findEvt = (types: SalesOrderHistoryEventType[]) =>
    history.find((h) => types.includes(h.eventType));

  const createdEvt = findEvt(['Order Created', 'Created']);
  const availEvt = findEvt(['Availability Checked']);
  const confirmEvt = findEvt(['Order Confirmed', 'Confirmed']);
  const reserveEvt = findEvt(['Stock Reserved']);
  const pickEvt = findEvt(['Picking Started', 'Picking Completed', 'Picked']);
  const packEvt = findEvt(['Packing Completed', 'Packed']);
  const dispatchEvt = findEvt(['Dispatched', 'Partially Dispatched']);
  const deliverEvt = findEvt(['Delivered']);

  const hasReserved =
    Boolean(reserveEvt) ||
    Boolean(order.confirmedAt) ||
    order.lines.some((l) => l.reservedQty > 0 || l.dispatchedQty > 0);
  const hasPicking =
    Boolean(pickEvt) ||
    Boolean(order.pickingStartedAt) ||
    Boolean(order.pickedAt) ||
    order.status === 'Picking' ||
    order.status === 'Packed' ||
    order.status === 'Partially Dispatched' ||
    order.status === 'Dispatched' ||
    order.status === 'Delivered';
  const hasPacked =
    Boolean(packEvt) ||
    Boolean(order.packedAt) ||
    order.status === 'Packed' ||
    order.status === 'Partially Dispatched' ||
    order.status === 'Dispatched' ||
    order.status === 'Delivered';
  const hasDispatched =
    Boolean(dispatchEvt) ||
    Boolean(order.dispatchedAt) ||
    (order.dispatches?.length ?? 0) > 0 ||
    order.lines.some((l) => l.dispatchedQty > 0);
  const hasDelivered =
    Boolean(deliverEvt) || Boolean(order.deliveredAt) || order.status === 'Delivered';

  return [
    {
      key: 'created',
      label: 'Order Created',
      completed: true,
      timestamp: createdEvt?.timestamp ?? order.createdAt,
      actor: createdEvt?.performedBy ?? order.createdBy,
    },
    {
      key: 'availability',
      label: 'Availability Checked',
      completed: Boolean(availEvt || order.availabilityCheckedAt || order.confirmedAt),
      timestamp: availEvt?.timestamp ?? order.availabilityCheckedAt ?? order.confirmedAt,
      actor: availEvt?.performedBy ?? order.availabilityCheckedBy ?? order.confirmedBy,
    },
    {
      key: 'confirmed',
      label: 'Order Confirmed',
      completed: Boolean(confirmEvt || order.confirmedAt || order.status !== 'Draft' && order.status !== 'Cancelled'),
      timestamp: confirmEvt?.timestamp ?? order.confirmedAt,
      actor: confirmEvt?.performedBy ?? order.confirmedBy,
    },
    {
      key: 'reserved',
      label: 'Stock Reserved',
      completed: hasReserved,
      timestamp: reserveEvt?.timestamp ?? order.confirmedAt,
      actor: reserveEvt?.performedBy ?? order.confirmedBy,
    },
    {
      key: 'picking',
      label: 'Picking Started',
      completed: hasPicking,
      timestamp: pickEvt?.timestamp ?? order.pickingStartedAt ?? order.pickedAt,
      actor: pickEvt?.performedBy ?? order.pickingStartedBy ?? order.pickedBy,
    },
    {
      key: 'packed',
      label: 'Packed',
      completed: hasPacked,
      timestamp: packEvt?.timestamp ?? order.packedAt,
      actor: packEvt?.performedBy ?? order.packedBy,
    },
    {
      key: 'dispatched',
      label: 'Dispatched',
      completed: hasDispatched,
      timestamp: dispatchEvt?.timestamp ?? order.dispatchedAt,
      actor: dispatchEvt?.performedBy ?? order.dispatches?.[0]?.dispatchedBy,
    },
    {
      key: 'delivered',
      label: 'Delivered',
      completed: hasDelivered,
      timestamp: deliverEvt?.timestamp ?? order.deliveredAt,
      actor: deliverEvt?.performedBy ?? order.deliveredBy,
    },
  ];
}

export const SalesOrderDetailsPage: React.FC = () => {
  const { state, user, routeContext, setAppState, navigate, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');
  const currency = state.organization.defaultCurrency;

  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    routeContext.selectedSalesOrderId || state.salesOrders[0]?.id || ''
  );
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [deliverRemarks, setDeliverRemarks] = useState('');
  const [printModalOpen, setPrintModalOpen] = useState(false);

  useEffect(() => {
    if (routeContext.selectedSalesOrderId) {
      setSelectedOrderId(routeContext.selectedSalesOrderId);
    } else if (
      (!selectedOrderId || !state.salesOrders.some((o) => o.id === selectedOrderId)) &&
      state.salesOrders.length > 0
    ) {
      setSelectedOrderId(state.salesOrders[0].id);
    }
  }, [routeContext.selectedSalesOrderId, state.salesOrders, selectedOrderId]);

  const order = useMemo(
    () => state.salesOrders.find((o) => o.id === selectedOrderId) || null,
    [state.salesOrders, selectedOrderId]
  );

  const customer = useMemo(
    () => (order ? state.customers.find((c) => c.id === order.customerId) : undefined),
    [state.customers, order]
  );

  const primaryWarehouse = useMemo(() => {
    if (!order) return undefined;
    const whId = order.warehouseId || order.lines[0]?.warehouseId;
    return state.warehouses.find((w) => w.id === whId);
  }, [order, state.warehouses]);

  const timelineSteps = useMemo(() => (order ? buildOrderTimeline(order) : []), [order]);

  const orderDispatches = useMemo(() => {
    if (!order) return [];
    if (order.dispatches && order.dispatches.length > 0) return order.dispatches;
    return (state.salesDispatches ?? []).filter((d) => d.salesOrderId === order.id);
  }, [order, state.salesDispatches]);

  const handleCheckAvailability = () => {
    if (!order) return;
    const res = recordSalesOrderAvailabilityCheck(
      state,
      order.id,
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not check availability.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(
      res.message || 'Availability checked.',
      res.message?.includes('insufficient') ? 'warning' : 'success'
    );
  };

  const handleReserve = () => {
    if (!order) return;
    const res = reserveSalesOrder(state, order.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not confirm order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order confirmed and stock reserved.', 'success');
  };

  const handleMarkDelivered = () => {
    if (!order) return;
    const res = deliverSalesOrder(
      state,
      order.id,
      user?.name ?? 'Demo User',
      deliverRemarks
    );
    if (!res.ok) {
      showToast(res.error || 'Could not mark order as delivered.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order marked as Delivered.', 'success');
    setDeliverOpen(false);
    setDeliverRemarks('');
  };

  const handleConfirmCancel = () => {
    if (!order) return;
    const res = cancelSalesOrder(state, order.id, user?.name ?? 'Demo User', cancelReason);
    if (!res.ok) {
      showToast(res.error || 'Could not cancel order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order cancelled.', 'info');
    setCancelOpen(false);
    setCancelReason('');
  };

  const canCancel =
    order &&
    order.status !== 'Dispatched' &&
    order.status !== 'Delivered' &&
    order.status !== 'Fulfilled' &&
    order.status !== 'Cancelled';

  const canFulfil =
    order &&
    (order.status === 'Confirmed' ||
      order.status === 'Picking' ||
      order.status === 'Packed' ||
      order.status === 'Partially Dispatched' ||
      order.status === 'Partially Fulfilled');

  const canMarkDelivered =
    order && (order.status === 'Dispatched' || order.status === 'Fulfilled');

  const hasDispatchDetails =
    orderDispatches.length > 0 || Boolean(order?.carrierName || order?.trackingNumber);

  return (
    <div className="space-y-5">
      {/* Header + Order Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('sales-order-list')}
            className="p-2 rounded-md bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#1E293B] cursor-pointer"
            title="Back to Sales Order List"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[#1E293B]">Sales Order Details</h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Complete order information, financial breakdown, order timeline, and stock availability
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.salesOrders.length > 0 && (
            <div className="w-64">
              <AppSelect
                value={selectedOrderId}
                onChange={setSelectedOrderId}
                size="sm"
                placeholder="Select sales order"
                options={state.salesOrders.map((o) => {
                  const cust = state.customers.find((c) => c.id === o.customerId);
                  return {
                    value: o.id,
                    label: `${o.orderNumber} · ${cust?.companyName ?? 'Customer'}`,
                  };
                })}
              />
            </div>
          )}
          {order && (
            <>
              <button
                type="button"
                onClick={() => navigate('sales-order-history', { selectedSalesOrderId: order.id })}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#64748B]" />
                History
              </button>
              <button
                type="button"
                onClick={() => setPrintModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#64748B]" />
                Print Sales Order
              </button>
            </>
          )}
        </div>
      </div>

      {!order ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-12 text-center space-y-3">
          <PackageCheck className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-[#1E293B]">No sales orders available</p>
          <p className="text-xs text-[#64748B]">
            Create a sales order to inspect line-level stock availability and order details.
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={() => navigate('sales-order-create')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
            >
              Create Sales Order
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Order Summary Banner & Status-Dependent Actions */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-lg font-mono font-bold text-[#1E293B]">
                  {order.orderNumber}
                </span>
                <StatusBadge label={order.status} />
                {order.fulfilmentStage && order.status !== 'Cancelled' && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-[#1E293B] border border-[#E2E8F0]">
                    Stage: {order.fulfilmentStage}
                  </span>
                )}
                {order.priceListName && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                    Price List: {order.priceListName}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">
                Order Date: <span className="text-[#1E293B] font-medium">{formatDate(order.orderDate)}</span>
                {' · '}Expected Delivery:{' '}
                <span className="text-[#1E293B] font-medium">
                  {formatDate(order.expectedShipmentDate)}
                </span>
                {primaryWarehouse && (
                  <>
                    {' · '}Warehouse:{' '}
                    <span className="text-[#1E293B] font-medium">{primaryWarehouse.name}</span>
                  </>
                )}
                {' · '}Payment Terms:{' '}
                <span className="text-[#1E293B] font-medium">
                  {order.paymentTerms || customer?.paymentTerms || 'Net 30'}
                </span>
              </p>
              <p className="text-[11px] text-[#64748B]">
                Created by <span className="text-[#1E293B] font-medium">{order.createdBy}</span> on{' '}
                {formatDateTime(order.createdAt)}
                {order.customerReference ? ` · Customer Ref: ${order.customerReference}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && order.status === 'Draft' && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('sales-order-create', { editSalesOrderId: order.id })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Draft
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckAvailability}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/60 rounded-md cursor-pointer"
                  >
                    <SearchCheck className="w-3.5 h-3.5" />
                    Check Availability
                  </button>
                  <button
                    type="button"
                    onClick={handleReserve}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirm Order
                  </button>
                </>
              )}
              {canEdit && canFulfil && (
                <button
                  type="button"
                  onClick={() =>
                    navigate('sales-order-fulfilment', { selectedSalesOrderId: order.id })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Start Fulfilment
                </button>
              )}
              {canEdit && canMarkDelivered && (
                <button
                  type="button"
                  onClick={() => {
                    setDeliverRemarks('');
                    setDeliverOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  Mark Delivered
                </button>
              )}
              {hasDispatchDetails && (
                <button
                  type="button"
                  onClick={() => setDispatchModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <Box className="w-3.5 h-3.5 text-[#0F766E]" />
                  View Dispatch Details ({orderDispatches.length})
                </button>
              )}
              {canEdit && canCancel && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelReason('');
                    setCancelOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-white border border-[#E2E8F0] hover:bg-red-50 rounded-md cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancel Order
                </button>
              )}
            </div>
          </div>

          {/* 8-Stage Order Timeline */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1E293B]">Order Timeline</h2>
              {order.status === 'Cancelled' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626]">
                  <XCircle className="w-3.5 h-3.5" />
                  Order Cancelled {order.cancelledAt ? `on ${formatDateTime(order.cancelledAt)}` : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {timelineSteps.map((step, idx) => (
                <div
                  key={step.key}
                  className={`p-2.5 rounded-md border text-xs ${
                    step.completed
                      ? 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono opacity-75">0{idx + 1}</span>
                    {step.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    )}
                  </div>
                  <p className="font-semibold mt-1 text-[11px] leading-tight text-[#1E293B]">
                    {step.label}
                  </p>
                  <p className="text-[10px] mt-1 leading-tight opacity-85">
                    {step.completed && step.timestamp ? formatDate(step.timestamp) : 'Pending'}
                  </p>
                  {step.completed && step.actor && (
                    <p className="text-[10px] truncate opacity-75">{step.actor}</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Customer Info + Order Info + Financial Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-[#1E293B] mb-2">Customer Information</h2>
                  <p className="font-semibold text-[#1E293B]">
                    {customer?.companyName ?? 'Customer'}
                  </p>
                  <p className="text-[11px] font-mono text-[#64748B]">
                    Customer ID: {customer?.id ?? order.customerId}
                  </p>
                  <p className="text-[#64748B]">Contact: {customer?.name || '—'}</p>
                  <p className="text-[#64748B]">Phone: {customer?.phone || customer?.mobile || '—'}</p>
                  <p className="text-[#64748B]">Email: {customer?.email || '—'}</p>
                  {customer?.gstin && (
                    <p className="font-mono text-[11px] text-[#64748B]">GSTIN: {customer.gstin}</p>
                  )}
                </div>
                <div className="space-y-2.5">
                  <h2 className="text-sm font-semibold text-[#1E293B] mb-2">Addresses &amp; Terms</h2>
                  <div>
                    <p className="text-[11px] font-medium text-[#64748B]">Billing Address</p>
                    <p className="text-[#1E293B] mt-0.5">{customer?.billingAddress || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[#64748B]">Shipping Address</p>
                    <p className="text-[#1E293B] mt-0.5">
                      {customer?.shippingAddress || customer?.billingAddress || '—'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <p className="text-[11px] font-medium text-[#64748B]">Warehouse</p>
                      <p className="text-[#1E293B] font-medium">{primaryWarehouse?.name ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#64748B]">Payment Terms</p>
                      <p className="text-[#1E293B] font-medium">
                        {order.paymentTerms || customer?.paymentTerms || 'Net 30'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              {order.notes && (
                <div className="pt-2.5 border-t border-[#E2E8F0] text-xs">
                  <span className="font-semibold text-[#1E293B]">Order Notes: </span>
                  <span className="text-[#64748B]">{order.notes}</span>
                </div>
              )}
              {order.status === 'Cancelled' && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  <span className="font-semibold">Cancelled</span>
                  {order.cancelledBy ? ` by ${order.cancelledBy}` : ''}
                  {order.cancelledAt ? ` on ${formatDateTime(order.cancelledAt)}` : ''}
                  {order.cancelReason ? ` · Reason: ${order.cancelReason}` : ''}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#1E293B]">Order Summary</h2>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Subtotal</span>
                  <span className="font-mono text-[#1E293B]">
                    {formatCurrency(order.subtotal, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Discount</span>
                  <span className="font-mono text-[#DC2626]">
                    -{formatCurrency(order.discountTotal, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Tax</span>
                  <span className="font-mono text-[#1E293B]">
                    {formatCurrency(order.taxTotal, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Shipping Charges</span>
                  <span className="font-mono text-[#1E293B]">
                    {formatCurrency(order.shippingCharges ?? 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-2.5 border-t border-[#E2E8F0] text-sm font-bold text-[#1E293B]">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatCurrency(order.grandTotal, currency)}</span>
                </div>
              </div>
              {(order.carrierName || order.trackingNumber || order.packageCount || orderDispatches.length > 0) && (
                <div className="pt-3 border-t border-[#E2E8F0] text-xs space-y-1">
                  <p className="font-semibold text-[#1E293B]">Fulfilment &amp; Dispatch</p>
                  {order.packageCount && (
                    <p className="text-[#64748B]">Packages: {order.packageCount}</p>
                  )}
                  {order.carrierName && (
                    <p className="text-[#64748B]">Courier: {order.carrierName}</p>
                  )}
                  {order.trackingNumber && (
                    <p className="text-[#64748B] font-mono">Tracking: {order.trackingNumber}</p>
                  )}
                  {orderDispatches.length > 0 && (
                    <p className="text-[#0F766E] font-medium">
                      Dispatches Logged: {orderDispatches.length} (
                      {orderDispatches.map((d) => d.dispatchNumber).join(', ')})
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Line Items & Live Stock Availability */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1E293B]">
                  Product Information &amp; Live Stock Availability
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Ordered, reserved, dispatched, and pending quantities with real-time warehouse stock balance
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Warehouse</th>
                    <th className="px-4 py-3 text-right">Ordered</th>
                    <th className="px-4 py-3 text-right">Reserved</th>
                    <th className="px-4 py-3 text-right">Dispatched</th>
                    <th className="px-4 py-3 text-right">Pending</th>
                    <th className="px-4 py-3 text-right">Selling Price</th>
                    <th className="px-4 py-3 text-right">Disc %</th>
                    <th className="px-4 py-3 text-right">Tax %</th>
                    <th className="px-4 py-3 text-right">WH Stock</th>
                    <th className="px-4 py-3">Availability</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-xs tabular-nums">
                  {order.lines.map((line) => {
                    const prod = state.products.find((p) => p.id === line.productId);
                    const wh = state.warehouses.find((w) => w.id === line.warehouseId);
                    const pending = Math.max(0, line.quantity - line.dispatchedQty);
                    const bal = prod?.trackInventory
                      ? getWarehouseBalance(state, line.productId, line.warehouseId)
                      : null;
                    const gross = line.quantity * line.unitPrice;
                    const lineTotal =
                      gross * (1 - line.discountPercent / 100) * (1 + line.taxPercent / 100);

                    const neededUnreserved = Math.max(0, pending - line.reservedQty);
                    const isTracked = Boolean(prod?.trackInventory);
                    const hasEnoughPhysical = !isTracked || (bal ? bal.physicalQty >= pending : false);
                    const hasEnoughAvailForNew =
                      !isTracked || (bal ? bal.availableQty >= neededUnreserved : false);

                    let availBadge: React.ReactNode;
                    if (!isTracked) {
                      availBadge = <StatusBadge label="Non-Tracked" tone="neutral" />;
                    } else if (pending === 0) {
                      availBadge = <StatusBadge label="Dispatched" tone="success" />;
                    } else if (order.status === 'Cancelled') {
                      availBadge = <StatusBadge label="Cancelled" tone="neutral" />;
                    } else if (hasEnoughPhysical && hasEnoughAvailForNew) {
                      availBadge = (
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {line.reservedQty >= pending ? 'Reserved' : 'Sufficient'}
                        </span>
                      );
                    } else {
                      availBadge = (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C] font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Insufficient
                        </span>
                      );
                    }

                    const otherWhStock =
                      isTracked && (!hasEnoughPhysical || !hasEnoughAvailForNew)
                        ? state.warehouses
                            .filter((w) => w.id !== line.warehouseId && w.status === 'Active')
                            .map((w) => ({
                              name: w.code,
                              avail: getWarehouseBalance(state, line.productId, w.id).availableQty,
                            }))
                            .filter((x) => x.avail > 0)
                        : [];

                    return (
                      <tr key={line.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1E293B]">
                            {prod?.name ?? 'Product'}
                          </p>
                          <p className="text-[11px] font-mono text-[#64748B]">
                            {prod?.sku} · {line.unit || prod?.unit || 'pcs'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">{wh?.name ?? 'Warehouse'}</td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-[#1E293B]">
                          {line.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#F59E0B]">
                          {line.reservedQty}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#16A34A]">
                          {line.dispatchedQty}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-[#1E293B]">
                          {pending}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#1E293B]">
                          {formatCurrency(line.unitPrice, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#64748B]">
                          {line.discountPercent}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#64748B]">
                          {line.taxPercent}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          {bal ? (
                            <span>
                              <span className="text-[#1E293B] font-semibold">{bal.physicalQty}</span>
                              <span className="text-[#64748B]"> / {bal.availableQty} avail</span>
                            </span>
                          ) : (
                            <span className="text-[#64748B]">Service</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {availBadge}
                          {otherWhStock.length > 0 && (
                            <span className="block text-[10px] text-[#64748B] mt-0.5">
                              Alt: {otherWhStock.map((x) => `${x.name} (${x.avail})`).join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-[#1E293B]">
                          {formatCurrency(lineTotal, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Cancel Order Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={order ? `Cancel ${order.orderNumber}` : 'Cancel Sales Order'}
        subtitle="Releases remaining reserved stock back to available warehouse inventory."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCancelOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Keep Order
            </button>
            <button
              type="button"
              onClick={handleConfirmCancel}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-md cursor-pointer"
            >
              Confirm Cancellation
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[#1E293B]">
            Cancellation Reason (optional)
          </label>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation..."
            className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
      </Modal>

      {/* Mark Delivered Modal */}
      <Modal
        open={deliverOpen}
        onClose={() => setDeliverOpen(false)}
        title={order ? `Confirm Delivery — ${order.orderNumber}` : 'Mark Order Delivered'}
        subtitle="Records customer delivery completion in the Sales Order timeline and history."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeliverOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleMarkDelivered}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
            >
              Confirm Delivery
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[#1E293B]">
            Delivery Remarks / POD Reference (optional)
          </label>
          <input
            type="text"
            value={deliverRemarks}
            onChange={(e) => setDeliverRemarks(e.target.value)}
            placeholder="e.g., Signed by receiving desk"
            className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
      </Modal>

      {/* View Dispatch Details Modal */}
      <Modal
        open={dispatchModalOpen}
        onClose={() => setDispatchModalOpen(false)}
        title={order ? `Dispatch Details — ${order.orderNumber}` : 'Dispatch Details'}
        subtitle="Recorded shipments, courier tracking numbers, and dispatched item quantities."
        size="lg"
      >
        {order && (
          <div className="space-y-3 text-xs">
            {orderDispatches.length === 0 ? (
              <div className="p-4 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                <p className="font-semibold text-[#1E293B]">Shipment Metadata</p>
                <p className="text-[#64748B]">Courier: {order.carrierName || '—'}</p>
                <p className="text-[#64748B] font-mono">
                  Tracking: {order.trackingNumber || '—'}
                </p>
                {order.dispatchedAt && (
                  <p className="text-[#64748B]">
                    Dispatched: {formatDateTime(order.dispatchedAt)}
                  </p>
                )}
              </div>
            ) : (
              orderDispatches.map((dsp) => {
                const whName =
                  state.warehouses.find((w) => w.id === dsp.warehouseId)?.name ?? dsp.warehouseId;
                return (
                  <div
                    key={dsp.id}
                    className="p-4 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0F766E]">
                          {dsp.dispatchNumber}
                        </span>
                        <span className="text-[#64748B]">· {formatDate(dsp.dispatchDate)}</span>
                        <span className="text-[#64748B]">· {whName}</span>
                      </div>
                      <span className="text-[11px] text-[#64748B]">
                        By {dsp.dispatchedBy}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <p className="text-[#64748B]">
                        Courier:{' '}
                        <span className="text-[#1E293B] font-medium">
                          {dsp.courierName || '—'}
                        </span>
                      </p>
                      <p className="text-[#64748B]">
                        Tracking #:{' '}
                        <span className="text-[#1E293B] font-mono font-medium">
                          {dsp.trackingNumber || '—'}
                        </span>
                      </p>
                    </div>
                    {dsp.remarks && (
                      <p className="text-[11px] text-[#64748B]">Remarks: {dsp.remarks}</p>
                    )}
                    <div className="border border-[#E2E8F0] rounded bg-white overflow-hidden">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 border-b border-[#E2E8F0] text-[#64748B]">
                          <tr>
                            <th className="px-3 py-1.5">Product</th>
                            <th className="px-3 py-1.5">SKU</th>
                            <th className="px-3 py-1.5 text-right">Dispatched Qty</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {dsp.lines.map((dl, idx) => {
                            const prod = state.products.find((p) => p.id === dl.productId);
                            return (
                              <tr key={`${dsp.id}-${idx}`}>
                                <td className="px-3 py-1.5 font-medium text-[#1E293B]">
                                  {prod?.name ?? 'Product'}
                                </td>
                                <td className="px-3 py-1.5 font-mono text-[#64748B]">
                                  {prod?.sku ?? '—'}
                                </td>
                                <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#16A34A]">
                                  {dl.dispatchedQty}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </Modal>

      {/* Print Sales Order Modal */}
      <Modal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        title={order ? `Print Sales Order — ${order.orderNumber}` : 'Print Sales Order'}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPrintModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer print:hidden"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer print:hidden"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </>
        }
      >
        {order && (
          <div className="space-y-4 text-xs text-[#1E293B]">
            <div className="flex flex-col sm:flex-row justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
              <div>
                <h3 className="text-base font-bold text-[#1E293B]">
                  {state.organization.legalName || state.organization.name}
                </h3>
                <p className="text-[#64748B]">{state.organization.address}</p>
                <p className="text-[#64748B]">
                  {state.organization.email} · {state.organization.phone}
                </p>
                <p className="font-mono text-[11px] text-[#64748B]">
                  GSTIN: {state.organization.gstin}
                </p>
              </div>
              <div className="sm:text-right space-y-0.5">
                <p className="text-sm font-bold text-[#0F766E]">SALES ORDER</p>
                <p className="font-mono font-bold text-base">{order.orderNumber}</p>
                <p className="text-[#64748B]">Order Date: {formatDate(order.orderDate)}</p>
                <p className="text-[#64748B]">
                  Expected Delivery: {formatDate(order.expectedShipmentDate)}
                </p>
                <p className="text-[#64748B]">Status: {order.status}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                <p className="text-[11px] font-semibold text-[#64748B] uppercase">Bill To</p>
                <p className="font-semibold mt-1">{customer?.companyName}</p>
                <p>{customer?.name}</p>
                <p className="text-[#64748B]">{customer?.billingAddress}</p>
                <p className="text-[#64748B]">{customer?.phone}</p>
              </div>
              <div className="p-3 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                <p className="text-[11px] font-semibold text-[#64748B] uppercase">Ship To</p>
                <p className="font-semibold mt-1">{customer?.companyName}</p>
                <p className="text-[#64748B]">
                  {customer?.shippingAddress || customer?.billingAddress}
                </p>
                <p className="text-[#64748B] mt-1">
                  Warehouse: {primaryWarehouse?.name || '—'}
                </p>
                <p className="text-[#64748B]">
                  Terms: {order.paymentTerms || 'Net 30'}
                  {order.customerReference ? ` · Ref: ${order.customerReference}` : ''}
                </p>
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Product / SKU</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                    <th className="px-3 py-2 text-right">Disc %</th>
                    <th className="px-3 py-2 text-right">Tax %</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {order.lines.map((line, i) => {
                    const prod = state.products.find((p) => p.id === line.productId);
                    const net =
                      line.quantity *
                      line.unitPrice *
                      (1 - line.discountPercent / 100) *
                      (1 + line.taxPercent / 100);
                    return (
                      <tr key={line.id}>
                        <td className="px-3 py-2 text-[#64748B]">{i + 1}</td>
                        <td className="px-3 py-2">
                          <span className="font-medium">{prod?.name}</span>
                          <span className="block text-[10px] font-mono text-[#64748B]">
                            {prod?.sku}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {line.quantity} {line.unit || prod?.unit || 'pcs'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatCurrency(line.unitPrice, currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{line.discountPercent}%</td>
                        <td className="px-3 py-2 text-right font-mono">{line.taxPercent}%</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatCurrency(net, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="w-64 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Subtotal</span>
                  <span className="font-mono">{formatCurrency(order.subtotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Discount</span>
                  <span className="font-mono">-{formatCurrency(order.discountTotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Tax</span>
                  <span className="font-mono">{formatCurrency(order.taxTotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Shipping Charges</span>
                  <span className="font-mono">
                    {formatCurrency(order.shippingCharges ?? 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0] font-bold text-sm">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatCurrency(order.grandTotal, currency)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
