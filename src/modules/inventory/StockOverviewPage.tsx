import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getProductStockSummary, getWarehouseBalance } from '../../services/inventoryEngine';
import { exportToCsv, formatNumber, getStockHealthStatus } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface StockOverviewRow {
  rowId: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  inTransitQty: number;
  damagedQty: number;
  reorderLevel: number;
  stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock';
}

export const StockOverviewPage: React.FC = () => {
  const { state, user, navigate, showToast } = useApp();
  const canEditInventory = canMutateModule(user, 'inventory');

  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const effectiveWarehouseFilter = warehouseFilter;

  const trackedProducts = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  // Global (or warehouse-scoped) KPI totals
  const summaryStats = useMemo(() => {
    let totalPhysical = 0;
    let totalReserved = 0;
    let totalAvailable = 0;
    let totalInTransit = 0;
    let totalDamaged = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const p of trackedProducts) {
      const s = getProductStockSummary(state, p.id);
      totalPhysical += s.physicalQty;
      totalReserved += s.reservedQty;
      totalAvailable += s.availableQty;
      totalInTransit += s.inTransitQty;
      totalDamaged += s.damagedQty;
      if (s.availableQty <= 0) outOfStockCount++;
      else if (s.availableQty <= p.reorderPoint) lowStockCount++;
    }

    return {
      totalPhysical,
      totalReserved,
      totalAvailable,
      totalInTransit,
      totalDamaged,
      lowStockCount,
      outOfStockCount,
    };
  }, [state, trackedProducts]);

  // Flatten warehouse-level rows (only include products that have stock activity in a warehouse)
  const rows = useMemo<StockOverviewRow[]>(() => {
    const result: StockOverviewRow[] = [];

    for (const p of trackedProducts) {
      const warehousesToShow =
        effectiveWarehouseFilter === 'All'
          ? state.warehouses
          : state.warehouses.filter((w) => w.id === effectiveWarehouseFilter);

      for (const wh of warehousesToShow) {
        const bal = getWarehouseBalance(state, p.id, wh.id);
        const hasAnyActivity =
          bal.physicalQty > 0 ||
          bal.reservedQty > 0 ||
          bal.inTransitQty > 0 ||
          bal.damagedQty > 0;

        if (!hasAnyActivity) continue;
        const health = getStockHealthStatus(bal.availableQty, p.reorderPoint, true);
        result.push({
          rowId: `${p.id}-${wh.id}`,
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          unit: p.unit,
          warehouseId: wh.id,
          warehouseName: wh.name,
          physicalQty: bal.physicalQty,
          reservedQty: bal.reservedQty,
          availableQty: bal.availableQty,
          inTransitQty: bal.inTransitQty,
          damagedQty: bal.damagedQty,
          reorderLevel: p.reorderPoint,
          stockStatus: health === 'Non-Tracked' ? 'In Stock' : health,
        });
      }
    }

    const q = search.trim().toLowerCase();
    return result.filter((r) => {
      if (q) {
        const hit =
          r.productName.toLowerCase().includes(q) ||
          r.sku.toLowerCase().includes(q) ||
          r.warehouseName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (statusFilter !== 'All' && r.stockStatus !== statusFilter) return false;
      return true;
    });
  }, [state, trackedProducts, warehouseFilter, statusFilter, search]);

  const columns: TableColumn<StockOverviewRow>[] = [
    {
      key: 'product',
      header: 'Product Name',
      sortValue: (r) => r.productName,
      render: (r) => <span className="font-semibold text-[#1E293B]">{r.productName}</span>,
    },
    {
      key: 'sku',
      header: 'SKU',
      sortValue: (r) => r.sku,
      render: (r) => <span className="font-mono text-xs text-[#64748B]">{r.sku}</span>,
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      sortValue: (r) => r.warehouseName,
      render: (r) => <span className="text-xs text-[#1E293B]">{r.warehouseName}</span>,
    },
    {
      key: 'physical',
      header: 'Physical Qty',
      align: 'right',
      sortValue: (r) => r.physicalQty,
      render: (r) => (
        <span className="font-mono text-xs text-[#1E293B]">{formatNumber(r.physicalQty)}</span>
      ),
    },
    {
      key: 'reserved',
      header: 'Reserved Qty',
      align: 'right',
      sortValue: (r) => r.reservedQty,
      render: (r) => (
        <span className="font-mono text-xs text-[#F59E0B]">{formatNumber(r.reservedQty)}</span>
      ),
    },
    {
      key: 'available',
      header: 'Available Qty',
      align: 'right',
      sortValue: (r) => r.availableQty,
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[#16A34A]">
          {formatNumber(r.availableQty)}
        </span>
      ),
    },
    {
      key: 'inTransit',
      header: 'In Transit',
      align: 'right',
      sortValue: (r) => r.inTransitQty,
      render: (r) => (
        <span className="font-mono text-xs text-[#64748B]">{formatNumber(r.inTransitQty)}</span>
      ),
    },
    {
      key: 'reorder',
      header: 'Reorder Level',
      align: 'right',
      sortValue: (r) => r.reorderLevel,
      render: (r) => (
        <span className="font-mono text-xs text-[#64748B]">{formatNumber(r.reorderLevel)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Stock Status',
      sortValue: (r) => r.stockStatus,
      render: (r) => <StatusBadge label={r.stockStatus} />,
    },
  ];

  const handleExport = () => {
    exportToCsv(
      'ayksa-stock-overview.csv',
      ['Product Name', 'SKU', 'Warehouse', 'Physical Qty', 'Reserved Qty', 'Available Qty', 'In Transit', 'Reorder Level', 'Status'],
      rows.map((r) => [
        r.productName,
        r.sku,
        r.warehouseName,
        r.physicalQty,
        r.reservedQty,
        r.availableQty,
        r.inTransitQty,
        r.reorderLevel,
        r.stockStatus,
      ])
    );
    showToast('Stock overview exported to CSV.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Overview</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Available Stock = Physical Stock − Reserved Stock (In-Transit excluded until received)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {canEditInventory && (
            <button
              type="button"
              onClick={() => navigate('stock-transfers')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              Transfer Stock
            </button>
          )}
        </div>
      </div>

      {/* 7 Inventory Status KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Stock', val: summaryStats.totalPhysical, color: 'text-[#1E293B]' },
          { label: 'Available Stock', val: summaryStats.totalAvailable, color: 'text-[#16A34A]' },
          { label: 'Reserved Stock', val: summaryStats.totalReserved, color: 'text-[#F59E0B]' },
          { label: 'In-Transit Stock', val: summaryStats.totalInTransit, color: 'text-[#0D9488]' },
          { label: 'Damaged Stock', val: summaryStats.totalDamaged, color: 'text-[#DC2626]' },
          { label: 'Low Stock SKUs', val: summaryStats.lowStockCount, color: 'text-[#F59E0B]' },
          { label: 'Out of Stock SKUs', val: summaryStats.outOfStockCount, color: 'text-[#DC2626]' },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white border border-[#E2E8F0] rounded-lg p-3.5"
          >
            <p className="text-[11px] font-medium text-[#64748B] truncate">{item.label}</p>
            <p className={`text-lg font-bold tabular-nums mt-1 ${item.color}`}>
              {formatNumber(item.val)}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, or warehouse..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        <select
          value={effectiveWarehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Warehouses</option>
          {state.warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.code})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Stock Statuses</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.rowId}
        pageSize={10}
        emptyTitle="No stock in warehouses yet"
        emptyDescription="Products added in Product Catalogue remain out of warehouses until you create a Purchase Order and accept a Goods Received Note (GRN)."
        emptyAction={
          <button
            type="button"
            onClick={() => navigate('purchase-orders')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
          >
            Go to Purchase Orders
          </button>
        }
      />
    </div>
  );
};
