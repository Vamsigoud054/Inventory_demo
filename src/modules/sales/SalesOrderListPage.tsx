import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  History,
  Plus,
  Search,
  ShoppingCart,
  Truck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { cancelSalesOrder, reserveSalesOrder } from '../../services/inventoryEngine';
import { SalesOrder } from '../../types/inventory';
import { exportToCsv, formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';

type SortField = 'orderNumber' | 'customer' | 'orderDate' | 'expectedShipmentDate' | 'grandTotal' | 'status';

export const SalesOrderListPage: React.FC = () => {
  const { state, user, setAppState, navigate, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');
  const currency = state.organization.defaultCurrency;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [warehouseFilter, setWarehouseFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [sortField, setSortField] = useState<SortField>('orderDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [cancelTarget, setCancelTarget] = useState<SalesOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const getOrderWarehouseNames = (so: SalesOrder): string => {
    const whIds = Array.from(
      new Set([so.warehouseId, ...so.lines.map((l) => l.warehouseId)].filter(Boolean) as string[])
    );
    if (whIds.length === 0) return '—';
    return whIds
      .map((id) => state.warehouses.find((w) => w.id === id)?.name ?? id)
      .join(', ');
  };

  const filteredAndSortedOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.salesOrders.filter((so) => {
      if (statusFilter !== 'All' && so.status !== statusFilter) return false;
      if (warehouseFilter !== 'All') {
        const matchesWh =
          so.warehouseId === warehouseFilter ||
          so.lines.some((l) => l.warehouseId === warehouseFilter);
        if (!matchesWh) return false;
      }
      if (dateFrom && so.orderDate < dateFrom) return false;
      if (dateTo && so.orderDate > dateTo) return false;
      if (q) {
        const cust = state.customers.find((c) => c.id === so.customerId);
        const hit =
          so.orderNumber.toLowerCase().includes(q) ||
          (cust?.companyName.toLowerCase().includes(q) ?? false) ||
          (cust?.name.toLowerCase().includes(q) ?? false) ||
          (so.customerReference?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'orderNumber') {
        cmp = a.orderNumber.localeCompare(b.orderNumber);
      } else if (sortField === 'customer') {
        const ca = state.customers.find((c) => c.id === a.customerId)?.companyName ?? '';
        const cb = state.customers.find((c) => c.id === b.customerId)?.companyName ?? '';
        cmp = ca.localeCompare(cb);
      } else if (sortField === 'orderDate') {
        cmp = a.orderDate.localeCompare(b.orderDate);
      } else if (sortField === 'expectedShipmentDate') {
        cmp = a.expectedShipmentDate.localeCompare(b.expectedShipmentDate);
      } else if (sortField === 'grandTotal') {
        cmp = a.grandTotal - b.grandTotal;
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    state.salesOrders,
    state.customers,
    search,
    statusFilter,
    warehouseFilter,
    dateFrom,
    dateTo,
    sortField,
    sortDir,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSortedOrders.slice(start, start + pageSize);
  }, [filteredAndSortedOrders, safePage, pageSize]);

  const metrics = useMemo(() => {
    const totalOrders = state.salesOrders.length;
    const draftOrders = state.salesOrders.filter((o) => o.status === 'Draft').length;
    const confirmedOrders = state.salesOrders.filter((o) => o.status === 'Confirmed').length;
    const pendingFulfilment = state.salesOrders.filter(
      (o) =>
        o.status === 'Confirmed' ||
        o.status === 'Picking' ||
        o.status === 'Packed' ||
        o.status === 'Partially Dispatched' ||
        o.status === 'Partially Fulfilled'
    ).length;
    const dispatchedOrders = state.salesOrders.filter(
      (o) =>
        o.status === 'Partially Dispatched' ||
        o.status === 'Dispatched' ||
        o.status === 'Delivered' ||
        o.status === 'Partially Fulfilled' ||
        o.status === 'Fulfilled'
    ).length;
    const totalSalesValue = state.salesOrders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.grandTotal, 0);
    return {
      totalOrders,
      draftOrders,
      confirmedOrders,
      pendingFulfilment,
      dispatchedOrders,
      totalSalesValue,
    };
  }, [state.salesOrders]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleReserve = (order: SalesOrder) => {
    const res = reserveSalesOrder(state, order.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not confirm order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order confirmed and stock reserved.', 'success');
  };

  const handleConfirmCancel = () => {
    if (!cancelTarget) return;
    const res = cancelSalesOrder(state, cancelTarget.id, user?.name ?? 'Demo User', cancelReason);
    if (!res.ok) {
      showToast(res.error || 'Could not cancel order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Order cancelled.', 'info');
    setCancelTarget(null);
    setCancelReason('');
  };

  const handleExport = () => {
    const headers = [
      'Sales Order #',
      'Customer Name',
      'Order Date',
      'Expected Delivery Date',
      'Warehouse',
      'Total Products',
      'Total Quantity',
      'Dispatched Quantity',
      'Order Amount',
      'Status',
    ];
    const rows = filteredAndSortedOrders.map((so) => {
      const cust = state.customers.find((c) => c.id === so.customerId);
      const totalQty = so.lines.reduce((s, l) => s + l.quantity, 0);
      const dispatchedQty = so.lines.reduce((s, l) => s + l.dispatchedQty, 0);
      return [
        so.orderNumber,
        cust?.companyName ?? 'Customer',
        so.orderDate,
        so.expectedShipmentDate,
        getOrderWarehouseNames(so),
        so.lines.length,
        totalQty,
        dispatchedQty,
        so.grandTotal.toFixed(2),
        so.status,
      ];
    });
    exportToCsv(`sales-orders-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    showToast(`Exported ${rows.length} sales order(s) to CSV.`, 'success');
  };

  const canCancelOrder = (so: SalesOrder) =>
    so.status !== 'Dispatched' &&
    so.status !== 'Delivered' &&
    so.status !== 'Fulfilled' &&
    so.status !== 'Cancelled';

  const canFulfilOrder = (so: SalesOrder) =>
    so.status === 'Confirmed' ||
    so.status === 'Picking' ||
    so.status === 'Packed' ||
    so.status === 'Partially Dispatched' ||
    so.status === 'Partially Fulfilled';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Sales Order List</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Display, filter, sort, export, and manage all customer sales orders
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('sales-order-history')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-[#64748B]" />
            Order History
          </button>
          {canEdit ? (
            <button
              type="button"
              onClick={() => navigate('sales-order-create')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create New Sales Order
            </button>
          ) : (
            <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md">
              View Only
            </span>
          )}
        </div>
      </div>

      {/* 6 Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Total Orders</p>
          <p className="text-xl font-bold text-[#1E293B] mt-1 tabular-nums">{metrics.totalOrders}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Draft Orders</p>
          <p className="text-xl font-bold text-[#64748B] mt-1 tabular-nums">{metrics.draftOrders}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Confirmed Orders</p>
          <p className="text-xl font-bold text-[#0F766E] mt-1 tabular-nums">
            {metrics.confirmedOrders}
          </p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Pending Fulfilment</p>
          <p className="text-xl font-bold text-[#F59E0B] mt-1 tabular-nums">
            {metrics.pendingFulfilment}
          </p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Dispatched Orders</p>
          <p className="text-xl font-bold text-[#16A34A] mt-1 tabular-nums">
            {metrics.dispatchedOrders}
          </p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-[#64748B]">Total Sales Value</p>
          <p className="text-lg font-bold text-[#1E293B] mt-1 font-mono tabular-nums truncate">
            {formatCurrency(metrics.totalSalesValue, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by order # or customer..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Picking">Picking</option>
          <option value="Packed">Packed</option>
          <option value="Partially Dispatched">Partially Dispatched</option>
          <option value="Dispatched">Dispatched</option>
          <option value="Delivered">Delivered</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        <select
          value={warehouseFilter}
          onChange={(e) => {
            setWarehouseFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Warehouses</option>
          {state.warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          title="Order Date From"
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        />
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            title="Order Date To"
            className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
          {(search || statusFilter !== 'All' || warehouseFilter !== 'All' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
                setWarehouseFilter('All');
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs font-medium text-[#64748B] hover:text-[#1E293B] bg-slate-100 rounded-md cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Sales Orders Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('orderNumber')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Sales Order #
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('customer')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Customer Name
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('orderDate')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Order Date
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('expectedShipmentDate')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Expected Delivery
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Warehouse</th>
                <th className="px-4 py-3 text-right">Products</th>
                <th className="px-4 py-3 text-right">Total Qty</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('grandTotal')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Order Amount
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#1E293B] cursor-pointer"
                  >
                    Order Status
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {pagedOrders.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-[#64748B]">
                    <ShoppingCart className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    <p className="font-medium text-[#1E293B]">No sales orders found</p>
                    <p className="text-[11px] mt-0.5">
                      {state.salesOrders.length === 0
                        ? 'Create your first sales order to reserve stock and manage fulfilment.'
                        : 'Try adjusting your search or filter criteria.'}
                    </p>
                  </td>
                </tr>
              )}
              {pagedOrders.map((so) => {
                const cust = state.customers.find((c) => c.id === so.customerId);
                const orderedTotal = so.lines.reduce((s, l) => s + l.quantity, 0);
                const dispatchedTotal = so.lines.reduce((s, l) => s + l.dispatchedQty, 0);
                const reservedTotal = so.lines.reduce((s, l) => s + l.reservedQty, 0);
                return (
                  <tr key={so.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          navigate('sales-order-details', { selectedSalesOrderId: so.id })
                        }
                        className="font-mono font-semibold text-[#0F766E] hover:underline cursor-pointer"
                      >
                        {so.orderNumber}
                      </button>
                      {so.customerReference && (
                        <span className="block text-[10px] text-[#64748B] font-mono">
                          Ref: {so.customerReference}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1E293B]">{cust?.companyName ?? 'Customer'}</p>
                      <p className="text-[11px] text-[#64748B]">{cust?.name}</p>
                    </td>
                    <td className="px-4 py-3 text-[#1E293B] tabular-nums whitespace-nowrap">
                      {formatDate(so.orderDate)}
                    </td>
                    <td className="px-4 py-3 text-[#64748B] tabular-nums whitespace-nowrap">
                      {formatDate(so.expectedShipmentDate)}
                    </td>
                    <td className="px-4 py-3 text-[#64748B] max-w-[180px] truncate">
                      {getOrderWarehouseNames(so)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1E293B]">
                      {so.lines.length}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <span className="font-mono font-semibold text-[#1E293B]">
                        {orderedTotal}
                      </span>
                      {(dispatchedTotal > 0 || reservedTotal > 0) && (
                        <span className="block text-[10px] text-[#64748B]">
                          {dispatchedTotal > 0 ? `${dispatchedTotal} disp` : ''}
                          {dispatchedTotal > 0 && reservedTotal > 0 ? ' · ' : ''}
                          {reservedTotal > 0 ? `${reservedTotal} res` : ''}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#1E293B] tabular-nums whitespace-nowrap">
                      {formatCurrency(so.grandTotal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={so.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            navigate('sales-order-details', { selectedSalesOrderId: so.id })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[#1E293B] bg-slate-100 hover:bg-slate-200 font-medium cursor-pointer"
                          title="View Sales Order Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                        {canEdit && so.status === 'Draft' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                navigate('sales-order-create', { editSalesOrderId: so.id })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 font-medium cursor-pointer"
                              title="Edit Draft"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReserve(so)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white rounded font-medium cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Confirm
                            </button>
                          </>
                        )}
                        {canEdit && canFulfilOrder(so) && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate('sales-order-fulfilment', { selectedSalesOrderId: so.id })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#16A34A] hover:bg-[#15803D] text-white rounded font-medium cursor-pointer"
                          >
                            <Truck className="w-3 h-3" />
                            Fulfil
                          </button>
                        )}
                        {canEdit && canCancelOrder(so) && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(so);
                              setCancelReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-[#E2E8F0] hover:bg-red-50 text-[#DC2626] rounded font-medium cursor-pointer"
                            title="Cancel Order"
                          >
                            <XCircle className="w-3 h-3" />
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

        {/* Pagination Footer */}
        <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span>
              Showing{' '}
              <strong className="text-[#1E293B]">
                {filteredAndSortedOrders.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
              </strong>{' '}
              to{' '}
              <strong className="text-[#1E293B]">
                {Math.min(safePage * pageSize, filteredAndSortedOrders.length)}
              </strong>{' '}
              of <strong className="text-[#1E293B]">{filteredAndSortedOrders.length}</strong> orders
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 text-xs bg-white border border-[#E2E8F0] rounded"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded text-[#1E293B] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="px-2 font-mono text-[#1E293B]">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded text-[#1E293B] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Cancel Order Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => {
          setCancelTarget(null);
          setCancelReason('');
        }}
        title={cancelTarget ? `Cancel ${cancelTarget.orderNumber}` : 'Cancel Sales Order'}
        subtitle="Releases remaining reserved stock back to available inventory while preserving any already-dispatched quantities."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setCancelTarget(null);
                setCancelReason('');
              }}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Keep Order
            </button>
            <button
              type="button"
              onClick={handleConfirmCancel}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md cursor-pointer"
            >
              Confirm Cancellation
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[#1E293B]">
            Cancellation Reason (optional)
          </label>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g., Customer requested cancellation, revised schedule..."
            className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
      </Modal>
    </div>
  );
};
