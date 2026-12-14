import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { StockLedgerEntry } from '../../types/inventory';
import { exportToCsv, formatCurrency, formatDate, formatNumber } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

export const StockLedgerPage: React.FC = () => {
  const { state, showToast } = useApp();
  const currency = state.organization.defaultCurrency;

  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');

  const effectiveWarehouseFilter = warehouseFilter;

  const txTypes = useMemo(
    () => Array.from(new Set(state.stockLedger.map((l) => l.transactionType))).sort(),
    [state.stockLedger]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.stockLedger.filter((entry) => {
      if (q) {
        const prod = state.products.find((p) => p.id === entry.productId);
        const hit =
          entry.sku.toLowerCase().includes(q) ||
          entry.referenceNumber.toLowerCase().includes(q) ||
          (prod?.name.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      if (effectiveWarehouseFilter !== 'All' && entry.warehouseId !== effectiveWarehouseFilter) return false;
      if (typeFilter !== 'All' && entry.transactionType !== typeFilter) return false;
      return true;
    });
  }, [state.stockLedger, state.products, search, effectiveWarehouseFilter, typeFilter]);

  const handleExport = () => {
    exportToCsv(
      'ayksa-stock-ledger.csv',
      ['Date', 'Product', 'SKU', 'Transaction Type', 'Reference', 'Warehouse', 'Qty In', 'Qty Out', 'Running Balance', 'Unit Cost', 'User'],
      filtered.map((l) => [
        l.date,
        state.products.find((p) => p.id === l.productId)?.name ?? '',
        l.sku,
        l.transactionType,
        l.referenceNumber,
        state.warehouses.find((w) => w.id === l.warehouseId)?.name ?? l.warehouseId,
        l.qtyIn,
        l.qtyOut,
        l.runningBalance,
        l.unitCost,
        l.responsibleUser,
      ])
    );
    showToast('Stock ledger exported to CSV.', 'success');
  };

  const columns: TableColumn<StockLedgerEntry>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (l) => l.date,
      render: (l) => <span className="text-xs text-[#64748B]">{formatDate(l.date)}</span>,
    },
    {
      key: 'product',
      header: 'Product',
      render: (l) => (
        <span className="text-xs font-medium text-[#1E293B]">
          {state.products.find((p) => p.id === l.productId)?.name ?? l.sku}
        </span>
      ),
    },
    {
      key: 'sku',
      header: 'SKU',
      sortValue: (l) => l.sku,
      render: (l) => <span className="font-mono text-xs text-[#64748B]">{l.sku}</span>,
    },
    {
      key: 'type',
      header: 'Transaction Type',
      sortValue: (l) => l.transactionType,
      render: (l) => (
        <StatusBadge
          label={l.transactionType.replace(/_/g, ' ')}
          tone={
            l.qtyIn > 0 ? 'success' : l.qtyOut > 0 ? 'warning' : 'neutral'
          }
        />
      ),
    },
    {
      key: 'ref',
      header: 'Reference #',
      render: (l) => <span className="font-mono text-xs text-[#1E293B]">{l.referenceNumber}</span>,
    },
    {
      key: 'wh',
      header: 'Warehouse',
      render: (l) => (
        <span className="text-xs text-[#1E293B]">
          {state.warehouses.find((w) => w.id === l.warehouseId)?.name ?? l.warehouseId}
        </span>
      ),
    },
    {
      key: 'qtyIn',
      header: 'Qty In',
      align: 'right',
      render: (l) => (
        <span className="font-mono text-xs font-semibold text-[#16A34A]">
          {l.qtyIn > 0 ? `+${formatNumber(l.qtyIn)}` : '—'}
        </span>
      ),
    },
    {
      key: 'qtyOut',
      header: 'Qty Out',
      align: 'right',
      render: (l) => (
        <span className="font-mono text-xs font-semibold text-[#DC2626]">
          {l.qtyOut > 0 ? `-${formatNumber(l.qtyOut)}` : '—'}
        </span>
      ),
    },
    {
      key: 'bal',
      header: 'Running Bal',
      align: 'right',
      render: (l) => (
        <span className="font-mono text-xs font-bold text-[#1E293B]">
          {formatNumber(l.runningBalance)}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Per Unit Cost',
      align: 'right',
      render: (l) => (
        <span className="font-mono text-xs text-[#64748B]">
          {formatCurrency(l.unitCost, currency)}
        </span>
      ),
    },
    {
      key: 'user',
      header: 'Responsible User',
      render: (l) => <span className="text-xs text-[#64748B]">{l.responsibleUser}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Ledger</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Immutable transaction-level audit history across all warehouses ({filtered.length} entries)
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Ledger CSV
        </button>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by SKU, product, or reference #..."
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
              {w.name}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Transaction Types</option>
          {txTypes.map((t) => (
            <option key={t} value={t}>
              {t.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      <DataTable data={filtered} columns={columns} rowKey={(l) => l.id} pageSize={12} />
    </div>
  );
};
