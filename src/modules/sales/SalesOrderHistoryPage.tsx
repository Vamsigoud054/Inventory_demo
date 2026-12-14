import React, { useEffect, useMemo, useState } from 'react';
import { Download, History, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  SalesOrderHistoryEvent,
  SalesOrderHistoryEventType,
  SalesOrderStatus,
} from '../../types/inventory';
import { exportToCsv, formatCurrency, formatDateTime } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { AppSelect } from '../../components/ui/AppSelect';

interface UnifiedHistoryRow {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  orderTotal: number;
  timestamp: string;
  eventType: SalesOrderHistoryEventType;
  previousStatus?: SalesOrderStatus;
  newStatus: SalesOrderStatus;
  summary: string;
  details?: string;
  performedBy: string;
}

const ACTIVITY_TYPES: SalesOrderHistoryEventType[] = [
  'Order Created',
  'Order Edited',
  'Availability Checked',
  'Order Confirmed',
  'Stock Reserved',
  'Picking Started',
  'Picking Completed',
  'Packing Completed',
  'Partially Dispatched',
  'Dispatched',
  'Delivered',
  'Order Cancelled',
  'Reservation Released',
];

function resolveEventTone(eventType: SalesOrderHistoryEventType) {
  switch (eventType) {
    case 'Dispatched':
    case 'Delivered':
      return 'success' as const;
    case 'Order Cancelled':
    case 'Cancelled':
    case 'Reservation Released':
      return 'error' as const;
    case 'Partially Dispatched':
    case 'Picking Started':
      return 'warning' as const;
    case 'Order Confirmed':
    case 'Confirmed':
    case 'Stock Reserved':
    case 'Picking Completed':
    case 'Picked':
    case 'Packing Completed':
    case 'Packed':
    case 'Availability Checked':
      return 'info' as const;
    default:
      return 'neutral' as const;
  }
}

export const SalesOrderHistoryPage: React.FC = () => {
  const { state, routeContext, navigate, showToast } = useApp();
  const currency = state.organization.defaultCurrency;

  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    routeContext.selectedSalesOrderId || ''
  );
  const [customerFilter, setCustomerFilter] = useState<string>('');
  const [eventFilter, setEventFilter] = useState<string>('All');
  const [userFilter, setUserFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (routeContext.selectedSalesOrderId) {
      setSelectedOrderId(routeContext.selectedSalesOrderId);
    }
  }, [routeContext.selectedSalesOrderId]);

  const allHistoryRows = useMemo<UnifiedHistoryRow[]>(() => {
    const rows: UnifiedHistoryRow[] = [];

    for (const so of state.salesOrders) {
      const custName =
        state.customers.find((c) => c.id === so.customerId)?.companyName ?? 'Customer';

      if (so.history && so.history.length > 0) {
        for (const evt of so.history as SalesOrderHistoryEvent[]) {
          rows.push({
            id: `${so.id}-${evt.id}`,
            orderId: so.id,
            orderNumber: so.orderNumber,
            customerId: so.customerId,
            customerName: custName,
            orderTotal: so.grandTotal,
            timestamp: evt.timestamp,
            eventType: evt.eventType,
            previousStatus: evt.previousStatus,
            newStatus: evt.newStatus,
            summary: evt.summary,
            details: evt.details,
            performedBy: evt.performedBy,
          });
        }
      } else {
        rows.push({
          id: `${so.id}-created`,
          orderId: so.id,
          orderNumber: so.orderNumber,
          customerId: so.customerId,
          customerName: custName,
          orderTotal: so.grandTotal,
          timestamp: so.createdAt,
          eventType: 'Order Created',
          newStatus: 'Draft',
          summary: `Sales order ${so.orderNumber} created for ${custName}.`,
          performedBy: so.createdBy,
        });
        if (so.status !== 'Draft') {
          const fallbackType: SalesOrderHistoryEventType =
            so.status === 'Cancelled'
              ? 'Order Cancelled'
              : so.status === 'Delivered'
              ? 'Delivered'
              : so.status === 'Dispatched' || so.status === 'Fulfilled'
              ? 'Dispatched'
              : so.status === 'Partially Dispatched' || so.status === 'Partially Fulfilled'
              ? 'Partially Dispatched'
              : 'Order Confirmed';
          rows.push({
            id: `${so.id}-status`,
            orderId: so.id,
            orderNumber: so.orderNumber,
            customerId: so.customerId,
            customerName: custName,
            orderTotal: so.grandTotal,
            timestamp: so.cancelledAt || so.dispatchedAt || so.createdAt,
            eventType: fallbackType,
            previousStatus: 'Draft',
            newStatus: so.status,
            summary: `${so.orderNumber} status updated to ${so.status}.`,
            performedBy: so.cancelledBy || so.createdBy,
          });
        }
      }
    }

    return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [state.salesOrders, state.customers]);

  const uniqueUsers = useMemo(() => {
    const names = Array.from(new Set(allHistoryRows.map((r) => r.performedBy).filter(Boolean)));
    return names.sort((a, b) => a.localeCompare(b));
  }, [allHistoryRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allHistoryRows.filter((row) => {
      if (selectedOrderId && row.orderId !== selectedOrderId) return false;
      if (customerFilter && row.customerId !== customerFilter) return false;
      if (eventFilter !== 'All' && row.eventType !== eventFilter) return false;
      if (userFilter !== 'All' && row.performedBy !== userFilter) return false;
      const rowDate = row.timestamp.slice(0, 10);
      if (dateFrom && rowDate < dateFrom) return false;
      if (dateTo && rowDate > dateTo) return false;
      if (q) {
        const hit =
          row.orderNumber.toLowerCase().includes(q) ||
          row.customerName.toLowerCase().includes(q) ||
          row.eventType.toLowerCase().includes(q) ||
          row.summary.toLowerCase().includes(q) ||
          row.performedBy.toLowerCase().includes(q) ||
          (row.details?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    allHistoryRows,
    selectedOrderId,
    customerFilter,
    eventFilter,
    userFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  const counts = useMemo(() => {
    const dispatches = allHistoryRows.filter(
      (r) => r.eventType === 'Dispatched' || r.eventType === 'Partially Dispatched'
    ).length;
    const cancellations = allHistoryRows.filter(
      (r) => r.eventType === 'Order Cancelled' || r.eventType === 'Cancelled'
    ).length;
    const statusChanges = allHistoryRows.filter(
      (r) => r.previousStatus && r.previousStatus !== r.newStatus
    ).length;
    return {
      total: allHistoryRows.length,
      dispatches,
      cancellations,
      statusChanges,
    };
  }, [allHistoryRows]);

  const handleExport = () => {
    const headers = [
      'Date & Time',
      'Sales Order #',
      'Customer Name',
      'Activity',
      'Previous Status',
      'New Status',
      'Performed By',
      'Remarks',
    ];
    const rows = filteredRows.map((r) => [
      formatDateTime(r.timestamp),
      r.orderNumber,
      r.customerName,
      r.eventType,
      r.previousStatus ?? '—',
      r.newStatus,
      r.performedBy,
      r.details ? `${r.summary} (${r.details})` : r.summary,
    ]);
    exportToCsv(`sales-order-history-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    showToast(`Exported ${rows.length} history event(s).`, 'success');
  };

  const hasActiveFilters =
    Boolean(selectedOrderId) ||
    Boolean(customerFilter) ||
    eventFilter !== 'All' ||
    userFilter !== 'All' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    Boolean(search);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Sales Order History</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Complete audit trail of order edits, availability checks, reservations, picking, packing, dispatches, and cancellations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" />
            Export CSV
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedOrderId('');
                setCustomerFilter('');
                setEventFilter('All');
                setUserFilter('All');
                setDateFrom('');
                setDateTo('');
                setSearch('');
              }}
              className="px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded-md cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Total History Events</p>
          <p className="text-xl font-bold text-[#1E293B] mt-1 tabular-nums">{counts.total}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Dispatches</p>
          <p className="text-xl font-bold text-[#16A34A] mt-1 tabular-nums">{counts.dispatches}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Cancellations</p>
          <p className="text-xl font-bold text-[#DC2626] mt-1 tabular-nums">
            {counts.cancellations}
          </p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Status Transitions</p>
          <p className="text-xl font-bold text-[#0F766E] mt-1 tabular-nums">
            {counts.statusChanges}
          </p>
        </div>
      </div>

      {/* Filters: Order #, Customer, Activity Type, Date Range, User */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, activity, remarks..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        <AppSelect
          value={selectedOrderId}
          onChange={setSelectedOrderId}
          size="sm"
          placeholder="All Sales Orders"
          options={[
            { value: '', label: 'All Sales Orders' },
            ...state.salesOrders.map((o) => ({
              value: o.id,
              label: `${o.orderNumber} (${o.status})`,
            })),
          ]}
        />
        <AppSelect
          value={customerFilter}
          onChange={setCustomerFilter}
          size="sm"
          placeholder="All Customers"
          options={[
            { value: '', label: 'All Customers' },
            ...state.customers.map((c) => ({
              value: c.id,
              label: c.companyName,
            })),
          ]}
        />
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Activity Types</option>
          {ACTIVITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        <select
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Users</option>
          {uniqueUsers.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <div className="lg:col-span-3 grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-medium text-[#64748B] mb-0.5">
              From Date
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-[#64748B] mb-0.5">
              To Date
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </div>

      {/* History Log Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Sales Order #</th>
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Previous Status</th>
                <th className="px-4 py-3">New Status</th>
                <th className="px-4 py-3">Performed By</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                    <History className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    <p className="font-medium text-[#1E293B]">No sales order history events</p>
                    <p className="text-[11px] mt-0.5">
                      Order creations, edits, availability checks, dispatches, and cancellations will appear here.
                    </p>
                  </td>
                </tr>
              )}
              {filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-[#64748B] whitespace-nowrap tabular-nums">
                    {formatDateTime(row.timestamp)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('sales-order-details', { selectedSalesOrderId: row.orderId })
                      }
                      className="font-mono font-semibold text-[#0F766E] hover:underline cursor-pointer"
                    >
                      {row.orderNumber}
                    </button>
                    <span className="block text-[10px] font-mono text-[#64748B]">
                      {formatCurrency(row.orderTotal, currency)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-[#1E293B]">{row.customerName}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge
                      label={row.eventType}
                      tone={resolveEventTone(row.eventType)}
                    />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {row.previousStatus ? (
                      <StatusBadge label={row.previousStatus} />
                    ) : (
                      <span className="text-[#64748B]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge label={row.newStatus} />
                  </td>
                  <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                    {row.performedBy}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-[#1E293B]">{row.summary}</p>
                    {row.details && (
                      <p className="text-[11px] text-[#64748B] mt-0.5">{row.details}</p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
