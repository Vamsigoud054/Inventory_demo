import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { getProductStockSummary, getWarehouseBalance, saveProduct } from '../../services/inventoryEngine';
import { getPriceListValidityStatus, priceListService } from '../../services/priceListService';
import { Product } from '../../types/inventory';
import {
  exportToCsv,
  formatCurrency,
  formatDate,
  formatNumber,
  getStockHealthStatus,
  parseCsvText,
} from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { ProductImage } from '../../components/ui/ProductImage';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { AppSelect } from '../../components/ui/AppSelect';
import { ConfirmModal, Modal } from '../../components/ui/Modal';

export const ProductCataloguePage: React.FC = () => {
  const { state, user, navigate, updateState, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'product-master');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');

  const currency = state.organization.defaultCurrency;

  const categories = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.category))).sort(),
    [state.products]
  );
  const brands = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.brand))).sort(),
    [state.products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (q) {
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.manufacturer?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (brandFilter !== 'All' && p.brand !== brandFilter) return false;
      if (typeFilter !== 'All' && p.productType !== typeFilter) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      return true;
    });
  }, [state.products, search, categoryFilter, brandFilter, typeFilter, statusFilter]);

  const handleExport = () => {
    const headers = [
      'Product Name',
      'SKU',
      'Barcode',
      'Product Type',
      'Category',
      'Brand',
      'Manufacturer',
      'Unit',
      'Selling Price',
      'Cost Price',
      'Available Stock',
      'Reorder Point',
      'Status',
    ];
    const rows = filteredProducts.map((p) => {
      const avail = p.trackInventory ? getProductStockSummary(state, p.id).availableQty : 0;
      return [
        p.name,
        p.sku,
        p.barcode,
        p.productType,
        p.category,
        p.brand,
        p.manufacturer || '',
        p.unit,
        p.sellingPrice,
        p.costPrice,
        p.trackInventory ? avail : 'N/A',
        p.reorderPoint,
        p.status,
      ];
    });
    exportToCsv('ayksa-product-catalogue.csv', headers, rows);
    showToast(`Exported ${filteredProducts.length} products to CSV.`, 'success');
  };

  const handleDownloadSampleCsv = () => {
    exportToCsv(
      'ayksa-product-import-template.csv',
      ['Product Name', 'SKU', 'Product Type', 'Category', 'Brand', 'Unit', 'Selling Price', 'Cost Price', 'Opening Stock', 'Reorder Point', 'Manufacturer'],
      [
        ['VoltLink Wireless Charger Pad', 'VL-WC-15W', 'Goods', 'Connectivity & Docks', 'VoltLink', 'pcs', 1499, 820, 40, 10, 'VoltLink Manufacturing Pvt Ltd'],
      ]
    );
  };

  const handleImportCsv = () => {
    const rows = parseCsvText(csvText);
    if (rows.length < 2) {
      showToast('Paste or upload a CSV with a header row and at least one product row.', 'error');
      return;
    }
    let workingState = state;
    let importedCount = 0;
    const errors: string[] = [];

    for (let i = 1; i < rows.length; i++) {
      const cols = rows[i];
      if (!cols[0] || !cols[1]) continue;
      const prodType = cols[2]?.toLowerCase() === 'service' ? 'Service' : 'Goods';
      const costPrice = Number(cols[7]) || 0;
      const res = saveProduct(
        workingState,
        {
          name: cols[0],
          sku: cols[1],
          barcode: `8901425${String(Math.floor(100000 + Math.random() * 899999))}`,
          productType: prodType,
          category: cols[3] || '',
          brand: cols[4] || '',
          manufacturer: cols[10]?.trim() || undefined,
          unit: cols[5] || 'pcs',
          description: 'Imported via CSV',
          sellingPrice: Number(cols[6]) || 0,
          salesCurrency: currency,
          salesAccount: 'Sales',
          salesDescription: '',
          costPrice,
          purchaseCurrency: currency,
          purchaseAccount: 'Cost of Goods Sold',
          purchaseDescription: '',
          trackInventory: prodType === 'Goods',
          inventoryAccount: 'Inventory Asset',
          reorderPoint: Number(cols[9]) || 10,
          openingStockQty: 0,
          openingStockRate: 0,
          openingStockValue: 0,
          status: 'Active',
        },
        user?.name ?? 'Demo User'
      );
      if (res.ok) {
        workingState = res.state.state;
        importedCount++;
      } else {
        errors.push(`Row ${i + 1}: ${res.error}`);
      }
    }

    if (importedCount > 0) {
      setAppState(workingState);
      showToast(`Imported ${importedCount} product(s).`, 'success');
      setImportOpen(false);
      setCsvText('');
    }
    if (errors.length > 0) {
      showToast(errors[0], 'warning');
    }
  };

  const handleDeleteProduct = (product: Product) => {
    updateState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== product.id),
      stockBalances: prev.stockBalances.filter((b) => b.productId !== product.id),
      stockLedger: prev.stockLedger.filter((l) => l.productId !== product.id),
      inwards: prev.inwards.filter((i) => i.productId !== product.id),
      outwards: prev.outwards.filter((o) => o.productId !== product.id),
      adjustments: prev.adjustments.filter((a) => a.productId !== product.id),
      transfers: prev.transfers
        .map((t) => ({ ...t, lines: t.lines.filter((l) => l.productId !== product.id) }))
        .filter((t) => t.lines.length > 0),
      salesOrders: prev.salesOrders
        .map((so) => ({ ...so, lines: so.lines.filter((l) => l.productId !== product.id) }))
        .filter((so) => so.lines.length > 0),
      salesReturns: prev.salesReturns
        .map((sr) => ({ ...sr, lines: sr.lines.filter((l) => l.productId !== product.id) }))
        .filter((sr) => sr.lines.length > 0),
      purchaseOrders: prev.purchaseOrders
        .map((po) => ({ ...po, lines: po.lines.filter((l) => l.productId !== product.id) }))
        .filter((po) => po.lines.length > 0),
      grns: prev.grns
        .map((g) => ({ ...g, lines: g.lines.filter((l) => l.productId !== product.id) }))
        .filter((g) => g.lines.length > 0),
      purchaseReturns: prev.purchaseReturns
        .map((pr) => ({ ...pr, lines: pr.lines.filter((l) => l.productId !== product.id) }))
        .filter((pr) => pr.lines.length > 0),
      suppliers: prev.suppliers.map((s) => ({
        ...s,
        mappedProductIds: s.mappedProductIds.filter((id) => id !== product.id),
      })),
      priceLists: prev.priceLists.map((pl) => ({
        ...pl,
        selectedProductIds: pl.selectedProductIds.filter((id) => id !== product.id),
        itemRates: pl.itemRates.filter((r) => r.productId !== product.id),
      })),
      bundles: prev.bundles
        .map((b) => ({
          ...b,
          components: b.components.filter((c) => c.productId !== product.id),
        }))
        .filter((b) => b.components.length > 0),
      productGroups: prev.productGroups
        .map((pg) => ({
          ...pg,
          variants: pg.variants.filter((v) => v.productId !== product.id),
        }))
        .filter((pg) => pg.variants.length > 0),
    }));
    showToast(`Deleted "${product.name}".`, 'info');
  };

  const handleClearAllProducts = () => {
    updateState((prev) => ({
      ...prev,
      products: [],
      bundles: [],
      productGroups: [],
      priceLists: [],
      stockBalances: [],
      transfers: [],
      adjustments: [],
      inwards: [],
      outwards: [],
      stockLedger: [],
      salesOrders: [],
      salesReturns: [],
      purchaseOrders: [],
      grns: [],
      purchaseReturns: [],
      suppliers: prev.suppliers.map((s) => ({ ...s, mappedProductIds: [] })),
    }));
    showToast('All products cleared. You can now add new products from scratch.', 'info');
  };

  const columns: TableColumn<Product>[] = [
    {
      key: 'image',
      header: 'Item',
      render: (p) => <ProductImage src={p.imageUrl} alt={p.name} sizeClass="w-10 h-10" />,
    },
    {
      key: 'name',
      header: 'Product Name',
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="min-w-[180px]">
          <button
            type="button"
            onClick={() => setViewProduct(p)}
            className="font-semibold text-[#1E293B] hover:text-[#0D9488] text-left cursor-pointer"
          >
            {p.name}
          </button>
          {p.barcode && (
            <p className="text-[11px] text-[#64748B] font-mono">{p.barcode}</p>
          )}
        </div>
      ),
    },
    {
      key: 'sku',
      header: 'SKU',
      sortValue: (p) => p.sku,
      render: (p) => <span className="font-mono text-xs text-[#1E293B]">{p.sku}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      sortValue: (p) => p.productType,
      render: (p) => <span className="text-xs text-[#64748B]">{p.productType}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      sortValue: (p) => p.category,
      render: (p) => <span className="text-xs text-[#1E293B]">{p.category}</span>,
    },
    {
      key: 'brand',
      header: 'Brand',
      sortValue: (p) => p.brand,
      render: (p) => <span className="text-xs text-[#64748B]">{p.brand}</span>,
    },
    {
      key: 'manufacturer',
      header: 'Manufacturer',
      sortValue: (p) => p.manufacturer || '',
      render: (p) => <span className="text-xs text-[#64748B]">{p.manufacturer || '—'}</span>,
    },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      sortValue: (p) => p.sellingPrice,
      render: (p) => (
        <span className="font-mono text-xs font-medium text-[#1E293B]">
          {formatCurrency(p.sellingPrice, p.salesCurrency)}
        </span>
      ),
    },
    {
      key: 'costPrice',
      header: 'Cost Price',
      align: 'right',
      sortValue: (p) => p.costPrice,
      render: (p) => (
        <span className="font-mono text-xs text-[#64748B]">
          {formatCurrency(p.costPrice, p.purchaseCurrency)}
        </span>
      ),
    },
    {
      key: 'stock',
      header: 'Available Stock',
      align: 'right',
      sortValue: (p) =>
        p.trackInventory ? getProductStockSummary(state, p.id).availableQty : -1,
      render: (p) => {
        if (!p.trackInventory) {
          return <span className="text-xs text-[#64748B]">Non-tracked</span>;
        }
        const summary = getProductStockSummary(state, p.id);
        const health = getStockHealthStatus(summary.availableQty, p.reorderPoint, true);
        return (
          <div className="inline-flex items-center justify-end gap-2">
            <span className="font-semibold text-xs text-[#1E293B] tabular-nums">
              {formatNumber(summary.availableQty)} {p.unit}
            </span>
            {health !== 'In Stock' && <StatusBadge label={health} />}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setViewProduct(p)}
            title="View"
            className="p-1.5 rounded text-[#64748B] hover:text-[#0D9488] hover:bg-slate-100 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => navigate('product-form', { editProductId: p.id })}
                title="Edit"
                className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('product-form', { duplicateProductId: p.id })}
                title="Duplicate"
                className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(p)}
                title="Delete"
                className="p-1.5 rounded text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Product Catalogue</h1>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            Total Products: <strong className="text-[#1E293B]">{state.products.length}</strong> ·{' '}
            Showing {filteredProducts.length}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && state.products.length > 0 && (
            <button
              type="button"
              onClick={() => setClearAllOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] bg-white border border-[#E2E8F0] rounded-md hover:bg-red-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Excel
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canEdit ? (
            <button
              type="button"
              onClick={() => navigate('product-form')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add New Product
            </button>
          ) : (
            <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md">
              View Only
            </span>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by name, SKU, barcode, or manufacturer..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
          />
        </div>
        <AppSelect
          size="sm"
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: 'All', label: 'All Categories' },
            ...categories.map((c) => ({ value: c, label: c })),
          ]}
        />
        <AppSelect
          size="sm"
          value={brandFilter}
          onChange={setBrandFilter}
          options={[
            { value: 'All', label: 'All Brands' },
            ...brands.map((b) => ({ value: b, label: b })),
          ]}
        />
        <AppSelect
          size="sm"
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: 'All', label: 'All Types' },
            { value: 'Goods', label: 'Goods' },
            { value: 'Service', label: 'Service' },
          ]}
        />
        <AppSelect
          size="sm"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'All', label: 'All Statuses' },
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive' },
          ]}
        />
      </div>

      {/* Catalogue Table */}
      <DataTable
        data={filteredProducts}
        columns={columns}
        rowKey={(p) => p.id}
        pageSize={8}
        emptyTitle={state.products.length === 0 ? 'Your product catalogue is empty' : 'No matching products'}
        emptyDescription={
          state.products.length === 0
            ? 'Add your first product to start managing SKUs, pricing, stock levels, and inventory operations.'
            : 'Create a new product or adjust your active filters.'
        }
        emptyAction={
          canEdit ? (
            <button
              type="button"
              onClick={() => navigate('product-form')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add New Product
            </button>
          ) : undefined
        }
      />

      {/* Product Details Modal */}
      <Modal
        open={Boolean(viewProduct)}
        onClose={() => setViewProduct(null)}
        title={viewProduct?.name ?? 'Product Details'}
        subtitle={viewProduct ? `SKU: ${viewProduct.sku} · ${viewProduct.productType}` : undefined}
        size="lg"
        footer={
          viewProduct && (
            <>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewProduct;
                    setViewProduct(null);
                    setDeleteTarget(target);
                  }}
                  className="px-4 py-2 text-xs font-medium text-[#DC2626] bg-white border border-[#E2E8F0] rounded-md hover:bg-red-50 mr-auto cursor-pointer"
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewProduct(null)}
                className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
              >
                Close
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const id = viewProduct.id;
                    setViewProduct(null);
                    navigate('product-form', { editProductId: id });
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                >
                  Edit Product
                </button>
              )}
            </>
          )
        }
      >
        {viewProduct && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <ProductImage
                src={viewProduct.imageUrl}
                alt={viewProduct.name}
                sizeClass="w-24 h-24"
              />
              <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-[#64748B] block">Category</span>
                  <span className="font-semibold text-[#1E293B]">{viewProduct.category}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Brand</span>
                  <span className="font-semibold text-[#1E293B]">{viewProduct.brand}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Manufacturer</span>
                  <span className="font-semibold text-[#1E293B]">
                    {viewProduct.manufacturer || 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Unit</span>
                  <span className="font-semibold text-[#1E293B]">{viewProduct.unit}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Selling Price</span>
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {formatCurrency(viewProduct.sellingPrice, viewProduct.salesCurrency)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Cost Price</span>
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {formatCurrency(viewProduct.costPrice, viewProduct.purchaseCurrency)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Status</span>
                  <StatusBadge label={viewProduct.status} />
                </div>
              </div>
            </div>

            {viewProduct.description && (
              <p className="text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3">
                {viewProduct.description}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1.5">
                <p className="font-semibold text-[#1E293B]">Purchase Information</p>
                <p className="text-[#64748B]">Account: {viewProduct.purchaseAccount}</p>
                <p className="text-[#64748B]">
                  Preferred Vendor:{' '}
                  {state.suppliers.find((s) => s.id === viewProduct.preferredVendorId)?.name ?? 'None'}
                </p>
              </div>
              <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1.5">
                <p className="font-semibold text-[#1E293B]">Sales Information</p>
                <p className="text-[#64748B]">Account: {viewProduct.salesAccount}</p>
                <p className="text-[#64748B]">
                  {viewProduct.salesDescription || 'No sales description'}
                </p>
              </div>
            </div>

            {state.priceLists.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1E293B]">
                  Linked Price Lists
                </p>
                <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Price List</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Applicable Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                      {state.priceLists
                        .filter(
                          (pl) =>
                            pl.appliesToAll || pl.selectedProductIds.includes(viewProduct.id)
                        )
                        .map((pl) => {
                          const validity = getPriceListValidityStatus(pl);
                          const calc = priceListService.calculateProductPrice(state, {
                            priceListId: pl.id,
                            productId: viewProduct.id,
                            quantity: 1,
                            organizationId: state.organization.id,
                            ignoreValidity: true,
                          });
                          const unitPrice =
                            calc.ok && calc.data ? calc.data.unitPrice : viewProduct.sellingPrice;
                          return (
                            <tr key={pl.id}>
                              <td className="px-3 py-2 font-medium text-[#1E293B]">{pl.name}</td>
                              <td className="px-3 py-2 text-[#64748B]">
                                {pl.priceListType} ({pl.pricingScheme})
                              </td>
                              <td className="px-3 py-2">
                                <StatusBadge label={validity} />
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#0F766E]">
                                {formatCurrency(unitPrice, pl.currency)}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {viewProduct.trackInventory && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1E293B]">
                  Warehouse Stock Breakdown (Reorder Point: {viewProduct.reorderPoint} {viewProduct.unit})
                </p>
                <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Warehouse</th>
                        <th className="px-3 py-2 text-right">Physical</th>
                        <th className="px-3 py-2 text-right">Reserved</th>
                        <th className="px-3 py-2 text-right">Available</th>
                        <th className="px-3 py-2 text-right">In Transit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                      {state.warehouses.map((wh) => {
                        const bal = getWarehouseBalance(state, viewProduct.id, wh.id);
                        return (
                          <tr key={wh.id}>
                            <td className="px-3 py-2 font-medium text-[#1E293B]">{wh.name}</td>
                            <td className="px-3 py-2 text-right">{bal.physicalQty}</td>
                            <td className="px-3 py-2 text-right text-[#F59E0B]">
                              {bal.reservedQty}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-[#16A34A]">
                              {bal.availableQty}
                            </td>
                            <td className="px-3 py-2 text-right text-[#64748B]">
                              {bal.inTransitQty}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Updated {formatDate(viewProduct.updatedAt)} · Inventory Account:{' '}
                  {viewProduct.inventoryAccount}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Import CSV / Excel Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Products from CSV / Excel"
        subtitle="Upload a CSV exported from Excel or paste comma-separated rows below."
        footer={
          <>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="px-3 py-2 text-xs font-medium text-[#0D9488] hover:underline mr-auto cursor-pointer"
            >
              Download Sample Template
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportCsv}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Import Products
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setCsvText(String(reader.result ?? ''));
              reader.readAsText(file);
            }}
            className="block w-full text-xs text-[#64748B] file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-[#E2E8F0] file:text-xs file:font-semibold file:bg-[#F8FAFC] file:text-[#1E293B]"
          />
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Product Name,SKU,Product Type,Category,Brand,Unit,Selling Price,Cost Price,Opening Stock,Reorder Point"
            className="w-full p-3 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDeleteProduct(deleteTarget)}
        title="Delete Product"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name}" (${deleteTarget?.sku})? Any associated stock balances and movement records for this item will also be removed.`}
        confirmLabel="Delete Product"
      />

      <ConfirmModal
        open={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        onConfirm={handleClearAllProducts}
        title="Clear All Products"
        message="Remove all products and their associated stock/order records so you can start with an empty catalogue? Warehouses, suppliers, and customers will be kept."
        confirmLabel="Clear All Products"
      />
    </div>
  );
};
