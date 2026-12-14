import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getProductStockSummary, getWarehouseBalance } from '../../services/inventoryEngine';
import { RouteId } from '../../types/inventory';
import {
  exportToCsv,
  formatCurrency,
  formatDate,
  formatNumber,
  todayIsoDate,
} from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { InventoryValueChart } from '../../components/ui/Charts';

export const ReportsPage: React.FC<{ routeId: RouteId }> = ({ routeId }) => {
  const { state, navigate, showToast } = useApp();
  const currency = state.organization.defaultCurrency;

  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 60);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(todayIsoDate());
  const [summaryMode, setSummaryMode] = useState<'summary' | 'valuation' | 'dead-stock' | 'ageing'>(
    'summary'
  );
  const [lowStockMode, setLowStockMode] = useState<'all-alerts' | 'low' | 'out'>('all-alerts');

  const q = search.trim().toLowerCase();

  // 1. Inventory Summary / Valuation / Dead Stock / Ageing
  const inventoryRows = useMemo(() => {
    const now = Date.now();
    return state.products
      .filter((p) => p.trackInventory && p.status === 'Active')
      .map((p) => {
        const s = getProductStockSummary(state, p.id);
        const costValue = s.physicalQty * p.costPrice;
        const retailValue = s.physicalQty * p.sellingPrice;
        const salesMovements = state.stockLedger.filter(
          (l) => l.productId === p.id && l.transactionType === 'SALES_DISPATCH'
        );
        const lastSale = salesMovements[0]?.date;
        const createdMs = new Date(p.createdAt).getTime();
        const ageDays = Math.max(0, Math.floor((now - createdMs) / (1000 * 60 * 60 * 24)));
        const ageingBucket =
          ageDays <= 30 ? '0–30 Days' : ageDays <= 60 ? '31–60 Days' : '61+ Days';

        return {
          product: p,
          ...s,
          costValue,
          retailValue,
          potentialMargin: retailValue - costValue,
          hasRecentSales: salesMovements.length > 0,
          lastSaleDate: lastSale || 'Never Sold',
          ageDays,
          ageingBucket,
        };
      })
      .filter((r) => {
        if (q) {
          const hit =
            r.product.name.toLowerCase().includes(q) ||
            r.product.sku.toLowerCase().includes(q) ||
            r.product.category.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (summaryMode === 'dead-stock') {
          return !r.hasRecentSales && r.physicalQty > 0;
        }
        return true;
      });
  }, [state, q, summaryMode]);

  const totalCostValuation = inventoryRows.reduce((s, r) => s + r.costValue, 0);
  const totalRetailValuation = inventoryRows.reduce((s, r) => s + r.retailValue, 0);

  // Category valuation slices for chart
  const categorySlices = useMemo(() => {
    const palette = ['#0D9488', '#133A3A', '#16A34A', '#F59E0B', '#64748B'];
    const map = new Map<string, number>();
    for (const r of inventoryRows) {
      map.set(r.product.category, (map.get(r.product.category) ?? 0) + r.costValue);
    }
    return Array.from(map.entries()).map(([label, value], i) => ({
      label,
      value,
      color: palette[i % palette.length],
    }));
  }, [inventoryRows]);

  // 2. Stock Movement Report
  const movementRows = useMemo(() => {
    return state.stockLedger.filter((l) => {
      if (l.date < dateFrom || l.date > dateTo) return false;
      if (q) {
        const prod = state.products.find((p) => p.id === l.productId);
        const hit =
          l.sku.toLowerCase().includes(q) ||
          l.referenceNumber.toLowerCase().includes(q) ||
          (prod?.name.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.stockLedger, state.products, dateFrom, dateTo, q]);

  // 3. Low Stock & Out of Stock Report
  const lowStockRows = useMemo(() => {
    return inventoryRows.filter((r) => {
      const isOut = r.availableQty <= 0;
      const isLow = r.availableQty > 0 && r.availableQty <= r.product.reorderPoint;
      if (lowStockMode === 'out') return isOut;
      if (lowStockMode === 'low') return isLow;
      return isOut || isLow;
    });
  }, [inventoryRows, lowStockMode]);

  // 4. Warehouse Report
  const warehouseRows = useMemo(() => {
    return state.warehouses
      .map((wh) => {
        let skus = 0;
        let physical = 0;
        let reserved = 0;
        let inTransit = 0;
        let value = 0;
        for (const p of state.products) {
          if (!p.trackInventory) continue;
          const b = getWarehouseBalance(state, p.id, wh.id);
          if (b.physicalQty > 0 || b.inTransitQty > 0) skus++;
          physical += b.physicalQty;
          reserved += b.reservedQty;
          inTransit += b.inTransitQty;
          value += b.physicalQty * p.costPrice;
        }
        return {
          warehouse: wh,
          skus,
          physical,
          reserved,
          available: Math.max(0, physical - reserved),
          inTransit,
          value,
        };
      })
      .filter((r) =>
        q
          ? r.warehouse.name.toLowerCase().includes(q) ||
            r.warehouse.code.toLowerCase().includes(q)
          : true
      );
  }, [state, q]);

  // 5. Purchase Report
  const purchaseRows = useMemo(() => {
    return state.purchaseOrders.filter((po) => {
      if (po.orderDate < dateFrom || po.orderDate > dateTo) return false;
      if (q) {
        const sup = state.suppliers.find((s) => s.id === po.supplierId);
        const hit =
          po.poNumber.toLowerCase().includes(q) ||
          (sup?.name.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.purchaseOrders, state.suppliers, dateFrom, dateTo, q]);

  // 6. Sales Report
  const salesRows = useMemo(() => {
    return state.salesOrders.filter((so) => {
      if (so.orderDate < dateFrom || so.orderDate > dateTo) return false;
      if (q) {
        const cust = state.customers.find((c) => c.id === so.customerId);
        const hit =
          so.orderNumber.toLowerCase().includes(q) ||
          (cust?.companyName.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.salesOrders, state.customers, dateFrom, dateTo, q]);

  const reportTabs: { id: RouteId; label: string }[] = [
    { id: 'report-inventory-summary', label: 'Inventory Summary' },
    { id: 'report-stock-movement', label: 'Stock Movement' },
    { id: 'report-low-stock', label: 'Low & Out of Stock' },
    { id: 'report-warehouse', label: 'Warehouse Report' },
    { id: 'report-purchase', label: 'Purchase Report' },
    { id: 'report-sales', label: 'Sales Report' },
  ];

  const handleExportCurrentReport = () => {
    if (routeId === 'report-inventory-summary') {
      exportToCsv(
        'ayksa-inventory-summary.csv',
        ['Product', 'SKU', 'Category', 'Physical', 'Reserved', 'Available', 'Cost Value', 'Retail Value', 'Ageing Bucket'],
        inventoryRows.map((r) => [
          r.product.name,
          r.product.sku,
          r.product.category,
          r.physicalQty,
          r.reservedQty,
          r.availableQty,
          r.costValue,
          r.retailValue,
          r.ageingBucket,
        ])
      );
    } else if (routeId === 'report-stock-movement') {
      exportToCsv(
        'ayksa-stock-movement.csv',
        ['Date', 'SKU', 'Type', 'Reference', 'Qty In', 'Qty Out', 'Running Balance'],
        movementRows.map((m) => [
          m.date,
          m.sku,
          m.transactionType,
          m.referenceNumber,
          m.qtyIn,
          m.qtyOut,
          m.runningBalance,
        ])
      );
    } else if (routeId === 'report-low-stock') {
      exportToCsv(
        'ayksa-low-stock-report.csv',
        ['Product', 'SKU', 'Available', 'Reorder Point', 'Deficit'],
        lowStockRows.map((r) => [
          r.product.name,
          r.product.sku,
          r.availableQty,
          r.product.reorderPoint,
          Math.max(0, r.product.reorderPoint - r.availableQty),
        ])
      );
    } else if (routeId === 'report-warehouse') {
      exportToCsv(
        'ayksa-warehouse-report.csv',
        ['Warehouse', 'Code', 'SKUs', 'Physical', 'Reserved', 'Available', 'In Transit', 'Valuation'],
        warehouseRows.map((r) => [
          r.warehouse.name,
          r.warehouse.code,
          r.skus,
          r.physical,
          r.reserved,
          r.available,
          r.inTransit,
          r.value,
        ])
      );
    } else if (routeId === 'report-purchase') {
      exportToCsv(
        'ayksa-purchase-report.csv',
        ['PO Number', 'Supplier', 'Order Date', 'Status', 'Grand Total'],
        purchaseRows.map((po) => [
          po.poNumber,
          state.suppliers.find((s) => s.id === po.supplierId)?.name ?? '',
          po.orderDate,
          po.status,
          po.grandTotal,
        ])
      );
    } else {
      exportToCsv(
        'ayksa-sales-report.csv',
        ['Order Number', 'Customer', 'Order Date', 'Status', 'Grand Total'],
        salesRows.map((so) => [
          so.orderNumber,
          state.customers.find((c) => c.id === so.customerId)?.companyName ?? '',
          so.orderDate,
          so.status,
          so.grandTotal,
        ])
      );
    }
    showToast('Report exported to CSV.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Reports &amp; Analytics</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Real-time stock valuation, movement audits, replenishment alerts, and trade performance
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCurrentReport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Report CSV
        </button>
      </div>

      {/* Report Switcher Tabs */}
      <div className="flex items-center gap-1.5 flex-wrap border-b border-[#E2E8F0] pb-3">
        {reportTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => navigate(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              routeId === t.id
                ? 'bg-[#133A3A] text-white'
                : 'bg-white text-[#64748B] border border-[#E2E8F0] hover:text-[#1E293B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Search & Date Filter Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter report records..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
          />
        </div>
        {(routeId === 'report-stock-movement' ||
          routeId === 'report-purchase' ||
          routeId === 'report-sales') && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
            <span className="text-[#64748B]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        )}
      </div>

      {/* REPORT 1: INVENTORY SUMMARY + VALUATION + DEAD STOCK + AGEING */}
      {routeId === 'report-inventory-summary' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <div className="md:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-[#64748B]">Total Cost Valuation</p>
                <p className="text-lg font-bold font-mono text-[#1E293B] mt-1 tabular-nums">
                  {formatCurrency(totalCostValuation, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Retail Sales Potential</p>
                <p className="text-lg font-bold font-mono text-[#16A34A] mt-1 tabular-nums">
                  {formatCurrency(totalRetailValuation, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Tracked SKUs</p>
                <p className="text-lg font-bold text-[#1E293B] mt-1 tabular-nums">
                  {inventoryRows.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Potential Gross Margin</p>
                <p className="text-lg font-bold font-mono text-[#0D9488] mt-1 tabular-nums">
                  {formatCurrency(totalRetailValuation - totalCostValuation, currency)}
                </p>
              </div>
            </div>

            <div className="md:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-3">
                Stock Valuation by Category
              </h2>
              <InventoryValueChart slices={categorySlices} currency={currency} />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'summary', label: 'Inventory Summary' },
                { id: 'valuation', label: 'Stock Valuation' },
                { id: 'dead-stock', label: 'Dead Stock Report' },
                { id: 'ageing', label: 'Inventory Ageing' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSummaryMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  summaryMode === m.id
                    ? 'bg-[#0F766E] text-white border-[#0D9488]'
                    : 'bg-white text-[#64748B] border-[#E2E8F0]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <DataTable
            data={inventoryRows}
            rowKey={(r) => r.product.id}
            columns={[
              {
                key: 'name',
                header: 'Product',
                sortValue: (r) => r.product.name,
                render: (r) => <span className="font-medium">{r.product.name}</span>,
              },
              {
                key: 'sku',
                header: 'SKU',
                render: (r) => <span className="font-mono text-xs text-[#64748B]">{r.product.sku}</span>,
              },
              {
                key: 'phys',
                header: 'Physical',
                align: 'right',
                sortValue: (r) => r.physicalQty,
                render: (r) => <span className="font-mono text-xs">{formatNumber(r.physicalQty)}</span>,
              },
              {
                key: 'avail',
                header: 'Available',
                align: 'right',
                sortValue: (r) => r.availableQty,
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-[#16A34A]">
                    {formatNumber(r.availableQty)}
                  </span>
                ),
              },
              {
                key: 'costVal',
                header: 'Cost Value',
                align: 'right',
                sortValue: (r) => r.costValue,
                render: (r) => (
                  <span className="font-mono text-xs">{formatCurrency(r.costValue, currency)}</span>
                ),
              },
              {
                key: 'retailVal',
                header: summaryMode === 'ageing' ? 'Ageing Bucket' : 'Retail Value',
                align: 'right',
                render: (r) =>
                  summaryMode === 'ageing' ? (
                    <span className="text-xs font-medium">
                      {r.ageingBucket} ({r.ageDays}d)
                    </span>
                  ) : (
                    <span className="font-mono text-xs">
                      {formatCurrency(r.retailValue, currency)}
                    </span>
                  ),
              },
              {
                key: 'lastSale',
                header: 'Last Sold',
                render: (r) => (
                  <span className="text-xs text-[#64748B]">
                    {r.lastSaleDate === 'Never Sold' ? 'Never Sold' : formatDate(r.lastSaleDate)}
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* REPORT 2: STOCK MOVEMENT */}
      {routeId === 'report-stock-movement' && (
        <DataTable
          data={movementRows}
          rowKey={(l) => l.id}
          columns={[
            {
              key: 'date',
              header: 'Date',
              sortValue: (l) => l.date,
              render: (l) => <span className="text-xs text-[#64748B]">{formatDate(l.date)}</span>,
            },
            {
              key: 'sku',
              header: 'SKU',
              render: (l) => <span className="font-mono text-xs">{l.sku}</span>,
            },
            {
              key: 'type',
              header: 'Movement Type',
              render: (l) => <StatusBadge label={l.transactionType.replace(/_/g, ' ')} />,
            },
            {
              key: 'ref',
              header: 'Reference #',
              render: (l) => <span className="font-mono text-xs">{l.referenceNumber}</span>,
            },
            {
              key: 'in',
              header: 'Qty In',
              align: 'right',
              render: (l) => (
                <span className="font-mono text-xs text-[#16A34A]">
                  {l.qtyIn > 0 ? `+${l.qtyIn}` : '—'}
                </span>
              ),
            },
            {
              key: 'out',
              header: 'Qty Out',
              align: 'right',
              render: (l) => (
                <span className="font-mono text-xs text-[#DC2626]">
                  {l.qtyOut > 0 ? `-${l.qtyOut}` : '—'}
                </span>
              ),
            },
            {
              key: 'bal',
              header: 'Balance',
              align: 'right',
              render: (l) => <span className="font-mono text-xs font-bold">{l.runningBalance}</span>,
            },
          ]}
        />
      )}

      {/* REPORT 3: LOW & OUT OF STOCK */}
      {routeId === 'report-low-stock' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(
              [
                { id: 'all-alerts', label: 'All Low & Out of Stock' },
                { id: 'low', label: 'Low Stock Only' },
                { id: 'out', label: 'Out of Stock Only' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLowStockMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  lowStockMode === m.id
                    ? 'bg-[#0F766E] text-white border-[#0D9488]'
                    : 'bg-white text-[#64748B] border-[#E2E8F0]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <DataTable
            data={lowStockRows}
            rowKey={(r) => r.product.id}
            emptyTitle="No low or out-of-stock products"
            emptyDescription="All tracked inventory items are stocked above their reorder thresholds."
            columns={[
              {
                key: 'name',
                header: 'Product Name',
                render: (r) => <span className="font-semibold">{r.product.name}</span>,
              },
              {
                key: 'sku',
                header: 'SKU',
                render: (r) => <span className="font-mono text-xs">{r.product.sku}</span>,
              },
              {
                key: 'avail',
                header: 'Available Qty',
                align: 'right',
                render: (r) => <span className="font-mono font-bold text-xs">{r.availableQty}</span>,
              },
              {
                key: 'reorder',
                header: 'Reorder Point',
                align: 'right',
                render: (r) => <span className="font-mono text-xs">{r.product.reorderPoint}</span>,
              },
              {
                key: 'deficit',
                header: 'Recommended Reorder',
                align: 'right',
                render: (r) => (
                  <span className="font-mono text-xs text-[#0D9488] font-semibold">
                    {Math.max(0, r.product.reorderPoint * 2 - r.availableQty)} {r.product.unit}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <StatusBadge label={r.availableQty <= 0 ? 'Out of Stock' : 'Low Stock'} />
                ),
              },
            ]}
          />
        </div>
      )}

      {/* REPORT 4: WAREHOUSE REPORT */}
      {routeId === 'report-warehouse' && (
        <DataTable
          data={warehouseRows}
          rowKey={(r) => r.warehouse.id}
          columns={[
            {
              key: 'wh',
              header: 'Warehouse',
              render: (r) => (
                <div>
                  <p className="font-semibold text-xs">{r.warehouse.name}</p>
                  <p className="text-[11px] font-mono text-[#64748B]">{r.warehouse.code}</p>
                </div>
              ),
            },
            {
              key: 'skus',
              header: 'Active SKUs',
              align: 'right',
              render: (r) => <span className="font-mono text-xs">{r.skus}</span>,
            },
            {
              key: 'phys',
              header: 'Physical Qty',
              align: 'right',
              render: (r) => <span className="font-mono text-xs">{formatNumber(r.physical)}</span>,
            },
            {
              key: 'res',
              header: 'Reserved Qty',
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs text-[#F59E0B]">{formatNumber(r.reserved)}</span>
              ),
            },
            {
              key: 'avail',
              header: 'Available Qty',
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs font-bold text-[#16A34A]">
                  {formatNumber(r.available)}
                </span>
              ),
            },
            {
              key: 'transit',
              header: 'In Transit',
              align: 'right',
              render: (r) => <span className="font-mono text-xs">{formatNumber(r.inTransit)}</span>,
            },
            {
              key: 'val',
              header: 'Inventory Value',
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs font-semibold">
                  {formatCurrency(r.value, currency)}
                </span>
              ),
            },
          ]}
        />
      )}

      {/* REPORT 5: PURCHASE REPORT */}
      {routeId === 'report-purchase' && (
        <DataTable
          data={purchaseRows}
          rowKey={(po) => po.id}
          columns={[
            {
              key: 'po',
              header: 'PO #',
              render: (po) => <span className="font-mono font-semibold text-xs">{po.poNumber}</span>,
            },
            {
              key: 'sup',
              header: 'Supplier',
              render: (po) => (
                <span className="text-xs">
                  {state.suppliers.find((s) => s.id === po.supplierId)?.name ?? 'Supplier'}
                </span>
              ),
            },
            {
              key: 'date',
              header: 'Order Date',
              render: (po) => <span className="text-xs text-[#64748B]">{formatDate(po.orderDate)}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (po) => <StatusBadge label={po.status} />,
            },
            {
              key: 'total',
              header: 'Total Value',
              align: 'right',
              render: (po) => (
                <span className="font-mono font-semibold text-xs">
                  {formatCurrency(po.grandTotal, currency)}
                </span>
              ),
            },
          ]}
        />
      )}

      {/* REPORT 6: SALES REPORT */}
      {routeId === 'report-sales' && (
        <DataTable
          data={salesRows}
          rowKey={(so) => so.id}
          columns={[
            {
              key: 'so',
              header: 'Order #',
              render: (so) => <span className="font-mono font-semibold text-xs">{so.orderNumber}</span>,
            },
            {
              key: 'cust',
              header: 'Customer',
              render: (so) => (
                <span className="text-xs">
                  {state.customers.find((c) => c.id === so.customerId)?.companyName ?? 'Customer'}
                </span>
              ),
            },
            {
              key: 'date',
              header: 'Order Date',
              render: (so) => <span className="text-xs text-[#64748B]">{formatDate(so.orderDate)}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (so) => <StatusBadge label={so.status} />,
            },
            {
              key: 'total',
              header: 'Grand Total',
              align: 'right',
              render: (so) => (
                <span className="font-mono font-semibold text-xs">
                  {formatCurrency(so.grandTotal, currency)}
                </span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
