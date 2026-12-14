import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Plus,
  Save,
  SearchCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import {
  AvailabilityCheckReport,
  checkSalesOrderAvailability,
  createSalesOrder,
  getWarehouseBalance,
  updateDraftSalesOrder,
} from '../../services/inventoryEngine';
import { priceListService } from '../../services/priceListService';
import { Customer } from '../../types/inventory';
import {
  formatCurrency,
  generateId,
  generateSequenceNumber,
  todayIsoDate,
} from '../../utils/formatters';
import { AppSelect } from '../../components/ui/AppSelect';
import { Modal } from '../../components/ui/Modal';

interface DraftSoLine {
  productId: string;
  warehouseId: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  taxPercent: string;
}

const PAYMENT_TERMS = ['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'];

export const CreateSalesOrderPage: React.FC = () => {
  const { state, user, routeContext, setAppState, updateState, navigate, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');
  const currency = state.organization.defaultCurrency;

  const editingOrder = useMemo(
    () =>
      routeContext.editSalesOrderId
        ? state.salesOrders.find(
            (o) => o.id === routeContext.editSalesOrderId && o.status === 'Draft'
          )
        : undefined,
    [routeContext.editSalesOrderId, state.salesOrders]
  );

  const activeProducts = useMemo(
    () => state.products.filter((p) => p.status === 'Active'),
    [state.products]
  );
  const activeWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );
  const defaultWarehouse = useMemo(
    () =>
      activeWarehouses.find((w) => w.id === user?.assignedWarehouseId) ||
      activeWarehouses.find((w) => w.isDefault) ||
      activeWarehouses[0],
    [activeWarehouses, user?.assignedWarehouseId]
  );

  const previewOrderNumber = useMemo(
    () =>
      editingOrder
        ? editingOrder.orderNumber
        : generateSequenceNumber('SO', state.salesOrders.length),
    [editingOrder, state.salesOrders.length]
  );

  const [customerId, setCustomerId] = useState(editingOrder?.customerId ?? '');
  const [defaultWarehouseId, setDefaultWarehouseId] = useState(
    editingOrder?.warehouseId ?? defaultWarehouse?.id ?? ''
  );
  const [customerReference, setCustomerReference] = useState(
    editingOrder?.customerReference ?? ''
  );
  const [paymentTerms, setPaymentTerms] = useState(
    editingOrder?.paymentTerms ?? 'Net 30'
  );
  const [selectedPriceListId, setSelectedPriceListId] = useState(
    editingOrder?.priceListId ?? ''
  );
  const [orderDate, setOrderDate] = useState(editingOrder?.orderDate ?? todayIsoDate());
  const [expectedShipmentDate, setExpectedShipmentDate] = useState(
    editingOrder?.expectedShipmentDate ?? todayIsoDate()
  );
  const [shippingCharges, setShippingCharges] = useState(
    String(editingOrder?.shippingCharges ?? 0)
  );
  const [notes, setNotes] = useState(editingOrder?.notes ?? '');
  const [lines, setLines] = useState<DraftSoLine[]>(() => {
    if (editingOrder && editingOrder.lines.length > 0) {
      return editingOrder.lines.map((l) => {
        const prod = state.products.find((p) => p.id === l.productId);
        return {
          productId: l.productId,
          warehouseId: l.warehouseId,
          quantity: String(l.quantity),
          unit: l.unit || prod?.unit || 'pcs',
          unitPrice: String(l.unitPrice),
          discountPercent: String(l.discountPercent),
          taxPercent: String(l.taxPercent),
        };
      });
    }
    return [
      {
        productId: '',
        warehouseId: defaultWarehouse?.id ?? '',
        quantity: '1',
        unit: 'pcs',
        unitPrice: '0',
        discountPercent: '0',
        taxPercent: '18',
      },
    ];
  });

  const [availabilityReport, setAvailabilityReport] = useState<AvailabilityCheckReport | null>(
    null
  );
  const [availabilityChecked, setAvailabilityChecked] = useState(false);

  // Quick New Customer Modal State
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustBilling, setNewCustBilling] = useState('');
  const [newCustShipping, setNewCustShipping] = useState('');
  const [newCustTerms, setNewCustTerms] = useState('Net 30');

  // Unique submission idempotency key per draft session
  const confirmIdempotencyRef = useRef<string>(generateId('IDEMP'));

  useEffect(() => {
    if (!editingOrder) return;
    setCustomerId(editingOrder.customerId);
    setDefaultWarehouseId(
      editingOrder.warehouseId ?? editingOrder.lines[0]?.warehouseId ?? defaultWarehouse?.id ?? ''
    );
    setCustomerReference(editingOrder.customerReference ?? '');
    setPaymentTerms(editingOrder.paymentTerms ?? 'Net 30');
    setSelectedPriceListId(editingOrder.priceListId ?? '');
    setOrderDate(editingOrder.orderDate);
    setExpectedShipmentDate(editingOrder.expectedShipmentDate);
    setShippingCharges(String(editingOrder.shippingCharges ?? 0));
    setNotes(editingOrder.notes);
    setLines(
      editingOrder.lines.map((l) => {
        const prod = state.products.find((p) => p.id === l.productId);
        return {
          productId: l.productId,
          warehouseId: l.warehouseId,
          quantity: String(l.quantity),
          unit: l.unit || prod?.unit || 'pcs',
          unitPrice: String(l.unitPrice),
          discountPercent: String(l.discountPercent),
          taxPercent: String(l.taxPercent),
        };
      })
    );
    setAvailabilityReport(null);
    setAvailabilityChecked(false);
  }, [editingOrder, defaultWarehouse?.id, state.products]);

  const selectedCustomer = useMemo(
    () => state.customers.find((c) => c.id === customerId),
    [state.customers, customerId]
  );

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
    if (cust?.paymentTerms) {
      setPaymentTerms(cust.paymentTerms);
    }
    if (
      cust?.priceListId &&
      applicableSalesPriceLists.some((pl) => pl.id === cust.priceListId)
    ) {
      handlePriceListChange(cust.priceListId);
    }
  };

  const handleApplyWarehouseToAll = (whId: string) => {
    setDefaultWarehouseId(whId);
    setAvailabilityReport(null);
    if (!whId) return;
    setLines((prev) => prev.map((l) => ({ ...l, warehouseId: whId })));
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
    const shipping = Math.max(0, Number(shippingCharges) || 0);
    return {
      subtotal,
      discountTotal,
      taxTotal,
      shipping,
      grandTotal: subtotal - discountTotal + taxTotal + shipping,
    };
  }, [lines, shippingCharges]);

  const handleCheckAvailability = () => {
    const parsedLines = lines.map((l) => ({
      productId: l.productId,
      warehouseId: l.warehouseId || defaultWarehouseId,
      quantity: Math.max(0, Number(l.quantity) || 0),
    }));
    const report = checkSalesOrderAvailability(state, parsedLines);
    setAvailabilityReport(report);
    if (!report.ok) {
      showToast(report.error || 'Could not check availability.', 'warning');
      return;
    }
    setAvailabilityChecked(true);
    if (report.allSufficient) {
      showToast('All selected products have sufficient available stock.', 'success');
    } else {
      showToast('Insufficient stock on one or more lines. See alternative warehouses below.', 'warning');
    }
  };

  const handleSwitchLineWarehouse = (lineIndex: number, altWarehouseId: string) => {
    const next = [...lines];
    next[lineIndex] = { ...next[lineIndex], warehouseId: altWarehouseId };
    setLines(next);
    const updatedReport = checkSalesOrderAvailability(
      state,
      next.map((l) => ({
        productId: l.productId,
        warehouseId: l.warehouseId || defaultWarehouseId,
        quantity: Math.max(0, Number(l.quantity) || 0),
      }))
    );
    setAvailabilityReport(updatedReport);
  };

  const handleSaveNewCustomer = () => {
    if (!newCustCompany.trim() || !newCustName.trim()) {
      showToast('Enter both Company / Customer Name and Contact Person.', 'warning');
      return;
    }
    const newId = generateId('CUS');
    const record: Customer = {
      id: newId,
      name: newCustName.trim(),
      displayName: newCustCompany.trim(),
      companyName: newCustCompany.trim(),
      email: newCustEmail.trim() || 'orders@customer.in',
      phone: newCustPhone.trim() || '+91 98000 00000',
      paymentTerms: newCustTerms,
      billingAddress: newCustBilling.trim() || 'Address on file',
      shippingAddress: newCustShipping.trim() || newCustBilling.trim() || 'Address on file',
      status: 'Active',
      createdAt: new Date().toISOString(),
    };
    updateState((prev) => ({
      ...prev,
      customers: [record, ...prev.customers],
    }));
    setCustomerId(newId);
    setPaymentTerms(newCustTerms);
    setNewCustomerOpen(false);
    setNewCustName('');
    setNewCustCompany('');
    setNewCustPhone('');
    setNewCustEmail('');
    setNewCustBilling('');
    setNewCustShipping('');
    showToast(`Customer "${record.companyName}" created and selected.`, 'success');
  };

  const handleSubmit = (confirmAndReserve: boolean) => {
    if (!canEdit) {
      showToast('Your role has read-only access to sales orders.', 'warning');
      return;
    }
    const appliedPl = selectedPriceListId
      ? applicableSalesPriceLists.find((pl) => pl.id === selectedPriceListId)
      : undefined;

    const payload = {
      customerId,
      warehouseId: defaultWarehouseId || lines[0]?.warehouseId,
      customerReference,
      paymentTerms,
      priceListId: appliedPl?.id,
      priceListName: appliedPl?.name,
      orderDate,
      expectedShipmentDate,
      shippingCharges: Math.max(0, Number(shippingCharges) || 0),
      notes,
      confirmAndReserve,
      availabilityChecked,
      idempotencyKey: confirmAndReserve ? confirmIdempotencyRef.current : undefined,
      lines: lines.map((l) => ({
        productId: l.productId,
        warehouseId: l.warehouseId || defaultWarehouseId,
        quantity: Math.max(0, Number(l.quantity) || 0),
        unit: l.unit || 'pcs',
        unitPrice: Math.max(0, Number(l.unitPrice) || 0),
        discountPercent: Math.max(0, Math.min(100, Number(l.discountPercent) || 0)),
        taxPercent: Math.max(0, Number(l.taxPercent) || 0),
      })),
    };

    const res = editingOrder
      ? updateDraftSalesOrder(state, editingOrder.id, payload, user?.name ?? 'Demo User')
      : createSalesOrder(state, payload, user?.name ?? 'Demo User');

    if (!res.ok) {
      showToast(res.error || 'Could not save sales order.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Sales order saved.', 'success');
    const targetOrderId = editingOrder
      ? editingOrder.id
      : res.state.salesOrders[0]?.id;
    if (targetOrderId) {
      navigate('sales-order-details', { selectedSalesOrderId: targetOrderId });
    } else {
      navigate('sales-order-list');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
            <h1 className="text-xl font-bold text-[#1E293B]">
              {editingOrder ? `Edit Draft ${editingOrder.orderNumber}` : 'Create Sales Order'}
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Select customer, warehouse, products, and check stock availability before confirming reservation
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="px-3 py-1.5 text-xs font-mono font-semibold bg-white border border-[#E2E8F0] rounded-md text-[#1E293B]">
            SO #: {previewOrderNumber}
          </span>
          {!canEdit && (
            <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md">
              View Only
            </span>
          )}
        </div>
      </div>

      {/* Customer & Order Information */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Customer Panel */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1E293B]">Customer Information</h2>
            {canEdit && (
              <button
                type="button"
                onClick={() => setNewCustomerOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded-md hover:bg-[#CCFBF1]/40 cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                New Customer
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Customer *
            </label>
            <AppSelect
              value={customerId}
              onChange={handleCustomerChange}
              size="sm"
              placeholder="Select customer"
              options={state.customers.map((c) => ({
                value: c.id,
                label: `${c.displayName || c.companyName}${
                  c.name && c.name !== (c.displayName || c.companyName) ? ` (${c.name})` : ''
                }`,
              }))}
            />
          </div>

          {selectedCustomer ? (
            <div className="p-3.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#1E293B]">{selectedCustomer.companyName}</span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  ID: {selectedCustomer.id}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#64748B]">
                <p>Contact: {selectedCustomer.name}</p>
                <p>Phone: {selectedCustomer.phone}</p>
                <p className="sm:col-span-2">Email: {selectedCustomer.email}</p>
              </div>
              <div className="pt-1.5 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="font-semibold text-[#1E293B] block">Billing Address</span>
                  <span className="text-[#64748B]">{selectedCustomer.billingAddress || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#1E293B] block">Shipping Address</span>
                  <span className="text-[#64748B]">
                    {selectedCustomer.shippingAddress || selectedCustomer.billingAddress || '—'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-md bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-xs text-[#64748B] text-center">
              Select an existing customer or click <strong>New Customer</strong> to register one.
            </div>
          )}
        </div>

        {/* Order Information Panel */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1E293B]">Order Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">
                Sales Order Number
              </label>
              <input
                type="text"
                readOnly
                value={previewOrderNumber}
                className="w-full px-3 py-2 bg-slate-100 border border-[#E2E8F0] rounded-md font-mono font-semibold text-[#1E293B]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">Order Date *</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">
                Expected Delivery Date *
              </label>
              <input
                type="date"
                value={expectedShipmentDate}
                onChange={(e) => setExpectedShipmentDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">Warehouse *</label>
              <AppSelect
                value={defaultWarehouseId}
                onChange={handleApplyWarehouseToAll}
                size="sm"
                placeholder="Select warehouse"
                options={activeWarehouses.map((w) => ({
                  value: w.id,
                  label: w.name,
                }))}
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">
                Customer Reference #
              </label>
              <input
                type="text"
                value={customerReference}
                onChange={(e) => setCustomerReference(e.target.value)}
                placeholder="e.g., PO-2026-441"
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">Payment Terms</label>
              <select
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              >
                {PAYMENT_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <label className="block font-semibold text-[#1E293B] mb-1">Price List</label>
              <select
                value={selectedPriceListId}
                onChange={(e) => handlePriceListChange(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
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
              <label className="block font-semibold text-[#1E293B] mb-1">
                Shipping Charges ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={shippingCharges}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '' || /^\d*\.?\d*$/.test(raw)) setShippingCharges(raw);
                }}
                onBlur={() => {
                  if (shippingCharges === '') setShippingCharges('0');
                }}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Product Selection */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1E293B]">Product Selection</h2>
            <p className="text-[11px] text-[#64748B]">
              Available Stock = Physical Stock − Reserved Stock per warehouse
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setAvailabilityReport(null);
              setLines((prev) => [
                ...prev,
                {
                  productId: '',
                  warehouseId: defaultWarehouseId,
                  quantity: '1',
                  unit: 'pcs',
                  unitPrice: '0',
                  discountPercent: '0',
                  taxPercent: '18',
                },
              ]);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded-md hover:bg-[#CCFBF1]/40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </button>
        </div>

        <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="px-2.5 py-2.5">Product *</th>
                <th className="px-2.5 py-2.5">SKU</th>
                <th className="px-2.5 py-2.5">Warehouse *</th>
                <th className="px-2.5 py-2.5 text-right">Avail Stock</th>
                <th className="px-2.5 py-2.5 text-right">Qty *</th>
                <th className="px-2.5 py-2.5">Unit</th>
                <th className="px-2.5 py-2.5 text-right">Selling Price</th>
                <th className="px-2.5 py-2.5 text-right">Disc %</th>
                <th className="px-2.5 py-2.5 text-right">Tax %</th>
                <th className="px-2.5 py-2.5 text-right">Line Total</th>
                <th className="px-2 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
              {lines.map((line, idx) => {
                const prod = state.products.find((p) => p.id === line.productId);
                const whId = line.warehouseId || defaultWarehouseId;
                const bal =
                  prod && whId && prod.trackInventory
                    ? getWarehouseBalance(state, line.productId, whId)
                    : null;
                const avail = prod ? (prod.trackInventory ? bal?.availableQty ?? 0 : null) : undefined;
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
                          const picked = state.products.find((p) => p.id === val);
                          const next = [...lines];
                          next[idx].productId = val;
                          next[idx].unit = picked?.unit || 'pcs';
                          next[idx].unitPrice = String(
                            resolveLineUnitPrice(
                              val,
                              Number(next[idx].quantity) || 1,
                              selectedPriceListId
                            )
                          );
                          setLines(next);
                          setAvailabilityReport(null);
                        }}
                        size="sm"
                        placeholder="Select product"
                        className="w-52"
                        options={activeProducts.map((p) => ({
                          value: p.id,
                          label: p.name,
                        }))}
                      />
                    </td>
                    <td className="px-2.5 py-2 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {prod?.sku || '—'}
                    </td>
                    <td className="px-2 py-2">
                      <AppSelect
                        value={whId}
                        onChange={(val) => {
                          const next = [...lines];
                          next[idx].warehouseId = val;
                          setLines(next);
                          setAvailabilityReport(null);
                        }}
                        size="sm"
                        placeholder="Select warehouse"
                        className="w-44"
                        options={activeWarehouses.map((w) => ({
                          value: w.id,
                          label: w.name,
                        }))}
                      />
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono whitespace-nowrap">
                      {avail === undefined ? (
                        <span className="text-[#64748B]">—</span>
                      ) : avail === null ? (
                        <span className="text-[#0F766E]">Service</span>
                      ) : (
                        <span
                          className={
                            avail < qtyNum
                              ? 'text-[#DC2626] font-bold'
                              : 'text-[#16A34A] font-semibold'
                          }
                          title={
                            bal
                              ? `Physical: ${bal.physicalQty}, Reserved: ${bal.reservedQty}, Available: ${bal.availableQty}`
                              : undefined
                          }
                        >
                          {avail}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        min="0"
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
                            setAvailabilityReport(null);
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
                    <td className="px-2.5 py-2 text-[#64748B] font-mono">
                      {line.unit || prod?.unit || 'pcs'}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        min="0"
                        step="any"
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
                    <td className="px-2.5 py-2 text-right font-mono font-semibold text-[#1E293B] whitespace-nowrap">
                      {formatCurrency(net, currency)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLines((prev) => prev.filter((_, i) => i !== idx));
                            setAvailabilityReport(null);
                          }}
                          className="p-1 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                          title="Remove product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Availability Check Results Panel */}
        {availabilityReport && availabilityReport.ok && (
          <div
            className={`p-4 rounded-md border text-xs space-y-2.5 ${
              availabilityReport.allSufficient
                ? 'bg-[#16A34A]/5 border-[#16A34A]/25'
                : 'bg-amber-50 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#1E293B]">
                {availabilityReport.allSufficient ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                    <span>Availability Check Passed — All Lines Sufficient</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-[#B45309]" />
                    <span>Availability Check — Stock Shortage Detected</span>
                  </>
                )}
              </div>
            </div>
            <div className="divide-y divide-[#E2E8F0] bg-white rounded border border-[#E2E8F0]">
              {availabilityReport.results.map((r) => (
                <div
                  key={r.index}
                  className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-[#1E293B]">
                      {r.productName} <span className="font-mono text-[#64748B]">({r.sku})</span>
                    </p>
                    <p className="text-[11px] text-[#64748B] font-mono">
                      {r.warehouseName} · Physical: {r.physicalQty} · Reserved: {r.reservedQty} ·
                      Available: {r.availableQty} · Requested: {r.cumulativeRequestedInWh}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.sufficient ? (
                      <span className="px-2 py-0.5 rounded bg-[#16A34A]/10 text-[#15803D] font-semibold">
                        Sufficient
                      </span>
                    ) : (
                      <>
                        <span className="px-2 py-0.5 rounded bg-[#DC2626]/10 text-[#B91C1C] font-semibold">
                          Short by {r.shortageQty}
                        </span>
                        {r.alternatives.map((alt) => (
                          <button
                            key={alt.warehouseId}
                            type="button"
                            onClick={() => handleSwitchLineWarehouse(r.index, alt.warehouseId)}
                            className="px-2.5 py-1 rounded bg-[#0F766E] text-white text-[11px] font-medium hover:bg-[#115E59] cursor-pointer"
                          >
                            Use {alt.warehouseName} ({alt.availableQty} avail)
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Notes + Order Calculation Summary */}
        <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shipping instructions, delivery schedule, or special notes..."
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div className="w-full sm:w-76 p-4 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5 text-xs tabular-nums self-start">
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
            <div className="flex justify-between">
              <span className="text-[#64748B]">Shipping Charges</span>
              <span className="font-mono">{formatCurrency(totals.shipping, currency)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#E2E8F0] font-bold text-sm text-[#1E293B]">
              <span>Grand Total</span>
              <span className="font-mono">{formatCurrency(totals.grandTotal, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('sales-order-list')}
          className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
        >
          Cancel
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckAvailability}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] hover:bg-[#CCFBF1]/40 rounded-md cursor-pointer"
          >
            <SearchCheck className="w-3.5 h-3.5" />
            Check Availability
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-[#64748B]" />
                {editingOrder ? 'Update Draft' : 'Save as Draft'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Order
              </button>
            </>
          )}
        </div>
      </div>

      {/* Create New Customer Modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="Add New Customer"
        subtitle="Create a customer record and immediately link it to this sales order."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewCustomerOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveNewCustomer}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
            >
              Create &amp; Select Customer
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">
              Customer / Company Name *
            </label>
            <input
              type="text"
              value={newCustCompany}
              onChange={(e) => setNewCustCompany(e.target.value)}
              placeholder="e.g., Horizon Electronics"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">Contact Person *</label>
            <input
              type="text"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="Full name"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">Contact Number</label>
            <input
              type="text"
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="+91 98..."
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">Email</label>
            <input
              type="email"
              value={newCustEmail}
              onChange={(e) => setNewCustEmail(e.target.value)}
              placeholder="orders@company.com"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-[#1E293B] mb-1">Payment Terms</label>
            <select
              value={newCustTerms}
              onChange={(e) => setNewCustTerms(e.target.value)}
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            >
              {PAYMENT_TERMS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">Billing Address</label>
            <textarea
              rows={2}
              value={newCustBilling}
              onChange={(e) => setNewCustBilling(e.target.value)}
              placeholder="Billing street, city, PIN"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1E293B] mb-1">Shipping Address</label>
            <textarea
              rows={2}
              value={newCustShipping}
              onChange={(e) => setNewCustShipping(e.target.value)}
              placeholder="Defaults to billing if empty"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
