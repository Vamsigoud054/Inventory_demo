import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Circle,
  IndianRupee,
  Package,
  PackageCheck,
  PackageX,
  ShoppingBag,
  ShoppingCart,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessRoute, canMutateModule } from '../../services/authService';
import { getProductStockSummary } from '../../services/inventoryEngine';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  todayIsoDate,
} from '../../utils/formatters';
import { ProductImage } from '../../components/ui/ProductImage';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { InventoryValueChart, StockMovementChart } from '../../components/ui/Charts';

type DashboardTab = 'dashboard' | 'getting-started' | 'recent-updates';
type DateRangeFilter = 'Today' | 'This Week' | 'This Month' | 'This Year' | 'Custom Range';

export const OverviewPage: React.FC = () => {
  const { user, state, navigate } = useApp();
  const [activeTab, setActiveTab] = useState<DashboardTab>('dashboard');
  const [topFilter, setTopFilter] = useState<DateRangeFilter>('This Month');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState<string>(todayIsoDate());
  const [activityFilter, setActivityFilter] = useState<string>('All');

  const currency = state.organization.defaultCurrency;

  // Compute real-time Inventory KPIs
  const kpis = useMemo(() => {
    const activeProducts = state.products.filter((p) => p.status === 'Active');
    let totalStockQty = 0;
    let totalInventoryValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const product of activeProducts) {
      if (!product.trackInventory) continue;
      const summary = getProductStockSummary(state, product.id);
      totalStockQty += summary.physicalQty;
      totalInventoryValue += summary.physicalQty * product.costPrice;
      if (summary.availableQty <= 0) {
        outOfStockCount++;
      } else if (summary.availableQty <= product.reorderPoint) {
        lowStockCount++;
      }
    }

    const activeWarehouses = state.warehouses.filter((w) => w.status === 'Active').length;

    return {
      totalProducts: activeProducts.length,
      totalStockQty,
      totalInventoryValue,
      activeWarehouses,
      lowStockCount,
      outOfStockCount,
    };
  }, [state]);

  // Top Selling Items filtered by date range
  const topSellingItems = useMemo(() => {
    const now = new Date();
    const todayStr = todayIsoDate();

    const inRange = (orderDate: string) => {
      if (topFilter === 'Today') return orderDate === todayStr;
      const d = new Date(orderDate);
      if (Number.isNaN(d.getTime())) return true;
      if (topFilter === 'This Week') {
        const diff = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
        return diff >= 0 && diff <= 7;
      }
      if (topFilter === 'This Month') {
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }
      if (topFilter === 'This Year') {
        return d.getFullYear() === now.getFullYear();
      }
      if (topFilter === 'Custom Range') {
        return orderDate >= customStart && orderDate <= customEnd;
      }
      return true;
    };

    const salesMap = new Map<
      string,
      { productId: string; unitsSold: number; salesValue: number }
    >();

    for (const so of state.salesOrders) {
      if (so.status === 'Cancelled' || so.status === 'Draft') continue;
      if (!inRange(so.orderDate)) continue;
      for (const line of so.lines) {
        const soldUnits = line.dispatchedQty > 0 ? line.dispatchedQty : line.quantity;
        const netLineValue =
          soldUnits * line.unitPrice * (1 - (line.discountPercent || 0) / 100);
        const existing = salesMap.get(line.productId) || {
          productId: line.productId,
          unitsSold: 0,
          salesValue: 0,
        };
        existing.unitsSold += soldUnits;
        existing.salesValue += netLineValue;
        salesMap.set(line.productId, existing);
      }
    }

    return Array.from(salesMap.values())
      .map((entry) => ({
        ...entry,
        product: state.products.find((p) => p.id === entry.productId),
      }))
      .filter((entry) => Boolean(entry.product))
      .sort((a, b) => b.salesValue - a.salesValue)
      .slice(0, 3);
  }, [state.salesOrders, state.products, topFilter, customStart, customEnd]);

  // Stock Movement Chart (last 6 dates or buckets from stockLedger)
  const movementSeries = useMemo(() => {
    const buckets: { label: string; inward: number; outward: number }[] = [];
    const today = new Date();
    for (let i = 5; i >= 0; i--) {
      const start = new Date(today);
      start.setDate(today.getDate() - i * 7 - 6);
      const end = new Date(today);
      end.setDate(today.getDate() - i * 7);
      const startStr = start.toISOString().slice(0, 10);
      const endStr = end.toISOString().slice(0, 10);

      let inward = 0;
      let outward = 0;
      for (const entry of state.stockLedger) {
        if (entry.date >= startStr && entry.date <= endStr) {
          inward += entry.qtyIn;
          outward += entry.qtyOut;
        }
      }
      buckets.push({
        label: i === 0 ? 'This Wk' : `Wk -${i}`,
        inward,
        outward,
      });
    }
    return buckets;
  }, [state.stockLedger]);

  // Warehouse-wise Stock & Value
  const warehouseStats = useMemo(() => {
    const colors = ['#0D9488', '#133A3A', '#16A34A', '#F59E0B', '#64748B'];
    return state.warehouses.map((wh, idx) => {
      const balances = state.stockBalances.filter((b) => b.warehouseId === wh.id);
      let units = 0;
      let value = 0;
      for (const b of balances) {
        const prod = state.products.find((p) => p.id === b.productId);
        units += b.physicalQty;
        value += b.physicalQty * (prod?.costPrice ?? 0);
      }
      return {
        warehouse: wh,
        units,
        value,
        color: colors[idx % colors.length],
      };
    });
  }, [state.warehouses, state.stockBalances, state.products]);

  // Low stock alerts
  const lowStockAlerts = useMemo(() => {
    return state.products
      .filter((p) => p.trackInventory && p.status === 'Active')
      .map((p) => {
        const summary = getProductStockSummary(state, p.id);
        return { product: p, summary };
      })
      .filter((row) => row.summary.availableQty <= row.product.reorderPoint)
      .sort((a, b) => a.summary.availableQty - b.summary.availableQty)
      .slice(0, 6);
  }, [state]);

  const pendingPOs = useMemo(
    () =>
      state.purchaseOrders
        .filter((po) => po.status !== 'Received' && po.status !== 'Cancelled')
        .slice(0, 5),
    [state.purchaseOrders]
  );

  const pendingSOs = useMemo(
    () =>
      state.salesOrders
        .filter(
          (so) =>
            so.status !== 'Fulfilled' &&
            so.status !== 'Dispatched' &&
            so.status !== 'Delivered' &&
            so.status !== 'Cancelled'
        )
        .slice(0, 5),
    [state.salesOrders]
  );

  const canAddProducts = canAccessRoute(user, 'product-form');
  const canEditPurchases = canMutateModule(user, 'purchases');
  const canEditSales = canMutateModule(user, 'sales');
  const canEditInventory = canMutateModule(user, 'inventory');

  const incomingTransfersToAccept = useMemo(() => {
    if (!canEditInventory) return [];
    return state.transfers.filter((trf) => {
      if (trf.status !== 'In Transit' && trf.status !== 'Partially Received') return false;
      if (user?.assignedWarehouseId) {
        return trf.destinationWarehouseId === user.assignedWarehouseId;
      }
      const destHasAssignedStaff = state.users.some(
        (u) => u.status === 'Active' && u.assignedWarehouseId === trf.destinationWarehouseId
      );
      return !destHasAssignedStaff;
    });
  }, [state.transfers, state.users, canEditInventory, user?.assignedWarehouseId]);

  // Getting Started Checklist
  const onboardingChecklist = useMemo(() => {
    return [
      {
        title: 'Add your first product',
        description: 'Set up your product master with manufacturer, selling price, cost price, and reorder level.',
        completed: state.products.length > 0,
        actionLabel: 'Go to Product Catalogue',
        route: (canAddProducts ? 'product-form' : 'product-catalogue') as
          | 'product-form'
          | 'product-catalogue',
      },
      {
        title: 'Create your first warehouse',
        description: 'Configure physical storage locations to track stock across hubs.',
        completed: state.warehouses.length > 0,
        actionLabel: 'Manage Warehouses',
        route: 'warehouses' as const,
      },
      {
        title: 'Add your first supplier',
        description: 'Register vendor GSTIN details and map supplied SKUs.',
        completed: state.suppliers.length > 0,
        actionLabel: 'View Suppliers',
        route: 'suppliers' as const,
      },
      {
        title: 'Create your first purchase order',
        description: 'Order inventory from suppliers and accept incoming stock through GRN.',
        completed: state.purchaseOrders.length > 0,
        actionLabel: canEditPurchases ? 'Create Purchase Order' : 'View Purchase Orders',
        route: 'purchase-orders' as const,
      },
      {
        title: 'Create your first sales order',
        description: 'Reserve available inventory and dispatch customer shipments.',
        completed: state.salesOrders.length > 0,
        actionLabel: canEditSales ? 'Create Sales Order' : 'View Sales Orders',
        route: 'sales-orders' as const,
      },
    ];
  }, [state, canAddProducts, canEditPurchases, canEditSales]);

  const completedSteps = onboardingChecklist.filter((s) => s.completed).length;

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'All') return state.activities;
    return state.activities.filter((a) => a.module === activityFilter);
  }, [state.activities, activityFilter]);

  return (
    <div className="space-y-6">
      {/* Personalized Greeting + Dashboard Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">
            Hello, {user?.name ?? 'Demo User'}!
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {user?.organizationName ?? state.organization.name}
            {user?.assignedWarehouseName
              ? ` · ${user.assignedWarehouseName} (${user.role})`
              : user?.role
              ? ` · ${user.role}`
              : ''}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-[#E2E8F0] rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'getting-started', label: 'Getting Started' },
              { id: 'recent-updates', label: 'Recent Updates' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-[#1E293B] shadow-xs'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {incomingTransfersToAccept.length > 0 && (
            <section className="bg-[#F0FDFA] border border-[#CCFBF1] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-8 h-8 rounded-md bg-[#0F766E] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#133A3A]">
                    Incoming Stock Transfers to Accept ({incomingTransfersToAccept.length})
                  </h2>
                  <p className="text-xs text-[#0F766E] mt-0.5 truncate">
                    {incomingTransfersToAccept
                      .map((trf) => {
                        const src = state.warehouses.find((w) => w.id === trf.sourceWarehouseId);
                        const dst = state.warehouses.find((w) => w.id === trf.destinationWarehouseId);
                        return `${trf.transferNumber} (${src?.name ?? trf.sourceWarehouseId} → ${dst?.name ?? trf.destinationWarehouseId})`;
                      })
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('stock-transfers')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer shrink-0 self-start sm:self-center"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                Review &amp; Accept Stock
              </button>
            </section>
          )}
          {/* 6 Inventory KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              {
                label: 'Total Products',
                value: formatNumber(kpis.totalProducts),
                icon: Package,
                tone: 'text-[#0D9488] bg-[#0D9488]/10',
                onClick: () => navigate('product-catalogue'),
              },
              {
                label: 'Total Stock Qty',
                value: formatNumber(kpis.totalStockQty),
                icon: Boxes,
                tone: 'text-[#133A3A] bg-slate-100',
                onClick: () => navigate('stock-overview'),
              },
              {
                label: 'Inventory Value',
                value: formatCurrency(kpis.totalInventoryValue, currency),
                icon: IndianRupee,
                tone: 'text-[#16A34A] bg-[#16A34A]/10',
                onClick: () => navigate('report-inventory-summary'),
              },
              {
                label: 'Active Warehouses',
                value: formatNumber(kpis.activeWarehouses),
                icon: WarehouseIcon,
                tone: 'text-[#0D9488] bg-[#0D9488]/10',
                onClick: () => navigate('warehouses'),
              },
              {
                label: 'Low Stock Items',
                value: formatNumber(kpis.lowStockCount),
                icon: AlertTriangle,
                tone: 'text-[#F59E0B] bg-[#F59E0B]/12',
                onClick: () => navigate('report-low-stock'),
              },
              {
                label: 'Out of Stock',
                value: formatNumber(kpis.outOfStockCount),
                icon: PackageX,
                tone: 'text-[#DC2626] bg-[#DC2626]/10',
                onClick: () => navigate('stock-overview'),
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={card.onClick}
                  className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#0D9488]/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#64748B] truncate">
                      {card.label}
                    </span>
                    <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${card.tone}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <p className="mt-2.5 text-xl font-bold text-[#1E293B] tabular-nums truncate">
                    {card.value}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Top Selling Items (Large Dashboard Card per Sketch) */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-semibold text-[#1E293B]">Top Selling Items</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Top three revenue-generating items across confirmed and fulfilled sales orders
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {topFilter === 'Custom Range' && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-2 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B]"
                    />
                    <span className="text-[#64748B]">to</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-2 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B]"
                    />
                  </div>
                )}
                <select
                  value={topFilter}
                  onChange={(e) => setTopFilter(e.target.value as DateRangeFilter)}
                  aria-label="Top selling items date filter"
                  className="px-3 py-1.5 text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
                >
                  <option value="Today">Today</option>
                  <option value="This Week">This Week</option>
                  <option value="This Month">This Month</option>
                  <option value="This Year">This Year</option>
                  <option value="Custom Range">Custom Range</option>
                </select>
              </div>
            </div>

            {topSellingItems.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#1E293B]">
                  No sales data recorded for {topFilter.toLowerCase()}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Create or confirm a sales order to track top selling items.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('sales-orders')}
                  className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                >
                  Go to Sales Orders
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
                {topSellingItems.map((item, idx) => (
                  <div
                    key={item.productId}
                    className="flex items-center gap-3.5 p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]"
                  >
                    <ProductImage
                      src={item.product!.imageUrl}
                      alt={item.product!.name}
                      sizeClass="w-16 h-16"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[#64748B]">
                        Rank #{idx + 1} · <span className="font-mono">{item.product!.sku}</span>
                      </p>
                      <h3 className="text-sm font-semibold text-[#1E293B] truncate mt-0.5">
                        {item.product!.name}
                      </h3>
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#64748B]">
                          <strong className="text-[#1E293B]">{formatNumber(item.unitsSold)}</strong>{' '}
                          {item.product!.unit} sold
                        </span>
                        <span className="font-mono font-semibold text-[#16A34A]">
                          {formatCurrency(item.salesValue, currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Charts Row: Stock Movement Chart + Inventory Value Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-base font-semibold text-[#1E293B]">Stock Movement Chart</h2>
                  <p className="text-xs text-[#64748B]">
                    6-week stock inward vs outward volume from the stock ledger
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('stock-ledger')}
                  className="text-xs font-medium text-[#0D9488] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Open Ledger
                </button>
              </div>
              <StockMovementChart data={movementSeries} />
            </section>

            <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#1E293B]">
                      Inventory Value by Warehouse
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Cost valuation across active fulfillment hubs
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('warehouses')}
                    className="text-xs font-medium text-[#0D9488] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Warehouses
                  </button>
                </div>
                <InventoryValueChart
                  slices={warehouseStats.map((w) => ({
                    label: w.warehouse.name,
                    value: w.value,
                    color: w.color,
                  }))}
                  currency={currency}
                />
              </div>

              <div className="mt-5 pt-4 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 text-center">
                {warehouseStats.map((w) => (
                  <div key={w.warehouse.id} className="px-2 py-1.5 rounded bg-[#F8FAFC]">
                    <p className="text-[11px] text-[#64748B] truncate">{w.warehouse.city}</p>
                    <p className="text-sm font-bold text-[#1E293B] tabular-nums mt-0.5">
                      {formatNumber(w.units)} units
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Operational Tables Row: Low Stock Alerts + Pending POs & Pending SOs */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Low Stock Alerts */}
            <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#1E293B]">Low Stock Alerts</h2>
                  <p className="text-xs text-[#64748B]">
                    Items at or below configured reorder point
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('report-low-stock')}
                  className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
                >
                  View Report
                </button>
              </div>
              {lowStockAlerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  {state.products.length === 0
                    ? 'No products in your catalogue yet. Add products to monitor reorder levels.'
                    : 'All tracked items are currently above reorder thresholds.'}
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {lowStockAlerts.map(({ product, summary }) => (
                    <div
                      key={product.id}
                      className="px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1E293B] truncate">
                          {product.name}
                        </p>
                        <p className="text-xs text-[#64748B] font-mono">
                          {product.sku} · Reorder at {product.reorderPoint} {product.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold text-[#1E293B] tabular-nums">
                          {summary.availableQty} avail
                        </span>
                        <StatusBadge
                          label={summary.availableQty <= 0 ? 'Out of Stock' : 'Low Stock'}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Pending POs & Pending SOs */}
            <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#1E293B]">
                    Pending Purchase &amp; Sales Orders
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Orders awaiting receipt, confirmation, or dispatch
                  </p>
                </div>
              </div>
              <div className="divide-y divide-[#E2E8F0]">
                {pendingPOs.map((po) => {
                  const sup = state.suppliers.find((s) => s.id === po.supplierId);
                  return (
                    <button
                      key={po.id}
                      type="button"
                      onClick={() =>
                        canEditPurchases &&
                        (po.status === 'Approved' || po.status === 'Partially Received')
                          ? navigate('grn', { preselectedPoId: po.id })
                          : navigate('purchase-orders')
                      }
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ShoppingBag className="w-4 h-4 text-[#0D9488] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#1E293B] truncate">
                            {po.poNumber} · {sup?.name ?? 'Supplier'}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            Expected {formatDate(po.expectedDeliveryDate)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-mono font-medium text-[#1E293B] tabular-nums">
                          {formatCurrency(po.grandTotal, currency)}
                        </span>
                        <StatusBadge label={po.status} />
                      </div>
                    </button>
                  );
                })}
                {pendingSOs.map((so) => {
                  const cust = state.customers.find((c) => c.id === so.customerId);
                  return (
                    <button
                      key={so.id}
                      type="button"
                      onClick={() => navigate('sales-orders')}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ShoppingCart className="w-4 h-4 text-[#16A34A] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#1E293B] truncate">
                            {so.orderNumber} · {cust?.companyName ?? 'Customer'}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            Ship by {formatDate(so.expectedShipmentDate)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-mono font-medium text-[#1E293B] tabular-nums">
                          {formatCurrency(so.grandTotal, currency)}
                        </span>
                        <StatusBadge label={so.status} />
                      </div>
                    </button>
                  );
                })}
                {pendingPOs.length === 0 && pendingSOs.length === 0 && (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    No pending purchase or sales orders.
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Recent Activities */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#1E293B]">Recent Activities</h2>
              <button
                type="button"
                onClick={() => setActiveTab('recent-updates')}
                className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
              >
                View All Updates
              </button>
            </div>
            {state.activities.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                No recent activity yet. Add your first product to begin tracking inventory operations.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {state.activities.slice(0, 5).map((act) => (
                  <div
                    key={act.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#1E293B]">{act.action}</span>
                      <span className="text-[#64748B]"> — {act.description}</span>
                    </div>
                    <div className="text-xs text-[#64748B] whitespace-nowrap shrink-0 tabular-nums">
                      {act.user} · {formatDateTime(act.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: GETTING STARTED */}
      {activeTab === 'getting-started' && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-lg font-semibold text-[#1E293B]">
                Organization Onboarding Checklist
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Complete these core inventory setup milestones to activate end-to-end operations.
              </p>
            </div>
            <div className="text-xs font-semibold text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-1.5 rounded-md tabular-nums">
              {completedSteps} of {onboardingChecklist.length} Completed
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F766E] transition-all duration-300"
              style={{ width: `${(completedSteps / onboardingChecklist.length) * 100}%` }}
            />
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {onboardingChecklist.map((step, index) => (
              <div
                key={step.title}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  {step.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-[#64748B] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-sm font-semibold text-[#1E293B]">
                        {index + 1}. {step.title}
                      </h3>
                      <StatusBadge label={step.completed ? 'Completed' : 'Pending'} />
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">{step.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(step.route)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0D9488] bg-[#0D9488]/10 hover:bg-[#0D9488]/15 rounded-md transition-colors shrink-0 cursor-pointer self-start sm:self-center"
                >
                  {step.actionLabel}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: RECENT UPDATES */}
      {activeTab === 'recent-updates' && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#1E293B]">Recent System Updates</h2>
              <p className="text-xs text-[#64748B]">
                Chronological log of catalog, inventory, purchase, and sales actions
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {['All', 'Product Master', 'Inventory', 'Purchases', 'Sales'].map((mod) => (
                <button
                  key={mod}
                  type="button"
                  onClick={() => setActivityFilter(mod)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    activityFilter === mod
                      ? 'bg-[#133A3A] text-white border-[#133A3A]'
                      : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#1E293B]'
                  }`}
                >
                  {mod}
                </button>
              ))}
            </div>
          </div>

          {filteredActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No activity entries in this module yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {filteredActivities.map((act) => (
                <div
                  key={act.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#1E293B]">{act.action}</span>
                      <span className="text-xs text-[#64748B]">· {act.module}</span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">{act.description}</p>
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums shrink-0 sm:text-right">
                    <p className="font-medium text-[#1E293B]">{act.user}</p>
                    <p>{formatDateTime(act.timestamp)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
