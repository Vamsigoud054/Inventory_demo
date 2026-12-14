export type ProductType = 'Goods' | 'Service';
export type RecordStatus = 'Active' | 'Inactive';

export type RouteId =
  | 'overview-dashboard'
  | 'product-catalogue'
  | 'product-form'
  | 'product-bundles'
  | 'product-groups'
  | 'price-lists'
  | 'stock-overview'
  | 'warehouses'
  | 'stock-transfers'
  | 'stock-adjustments'
  | 'stock-inward'
  | 'stock-outward'
  | 'stock-ledger'
  | 'sales-orders'
  | 'sales-order-list'
  | 'sales-order-create'
  | 'sales-order-details'
  | 'sales-order-fulfilment'
  | 'sales-order-history'
  | 'customers'
  | 'sales-returns'
  | 'purchase-orders'
  | 'suppliers'
  | 'grn'
  | 'purchase-returns'
  | 'report-inventory-summary'
  | 'report-stock-movement'
  | 'report-low-stock'
  | 'report-warehouse'
  | 'report-purchase'
  | 'report-sales'
  | 'settings-organization'
  | 'settings-units'
  | 'settings-categories'
  | 'settings-brands'
  | 'settings-users'
  | 'user-profile';

export type UserRole =
  | 'Admin'
  | 'Inventory Manager'
  | 'Warehouse Staff'
  | 'Sales Executive'
  | 'Viewer';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organizationId: string;
  organizationName: string;
  assignedWarehouseId?: string;
  assignedWarehouseName?: string;
  phone?: string;
  department?: string;
  status: RecordStatus;
  lastLoginAt: string;
}

export interface OrganizationSettings {
  id: string;
  name: string;
  legalName: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
  defaultCurrency: 'INR' | 'USD' | 'EUR';
  fiscalYearStart: string;
  lowStockDefaultThreshold: number;
  allowNegativeStock: boolean;
}

export interface AccountOption {
  code: string;
  name: string;
  type: 'Sales' | 'Purchase' | 'Inventory';
}

export interface UnitItem {
  id: string;
  name: string;
  symbol: string;
  description?: string;
  status: RecordStatus;
}

export interface CategoryItem {
  id: string;
  name: string;
  description?: string;
  status: RecordStatus;
}

export interface BrandItem {
  id: string;
  name: string;
  description?: string;
  status: RecordStatus;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  productType: ProductType;
  category: string;
  brand: string;
  manufacturer?: string;
  unit: string;
  description: string;
  imageUrl?: string;
  // Sales Information
  sellingPrice: number;
  salesCurrency: string;
  salesAccount: string;
  salesDescription: string;
  // Purchase Information
  costPrice: number;
  purchaseCurrency: string;
  purchaseAccount: string;
  purchaseDescription: string;
  preferredVendorId?: string;
  // Inventory Tracking
  trackInventory: boolean;
  inventoryAccount: string;
  reorderPoint: number;
  openingStockRecorded: boolean;
  openingStockQty: number;
  openingStockRate: number;
  openingStockValue: number;
  openingWarehouseId?: string;
  groupId?: string;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BundleComponent {
  productId: string;
  quantity: number;
}

export interface ProductBundle {
  id: string;
  name: string;
  sku: string;
  description: string;
  sellingPrice: number;
  components: BundleComponent[];
  status: RecordStatus;
  createdAt: string;
}

export interface ProductGroupAttribute {
  name: string;
  values: string[];
}

export interface ProductVariantSpec {
  id: string;
  productId: string;
  combinationLabel: string;
  sku: string;
  barcode: string;
  sellingPrice: number;
  costPrice: number;
  attributes: Record<string, string>;
}

export interface ProductGroup {
  id: string;
  name: string;
  category: string;
  brand: string;
  manufacturer?: string;
  unit: string;
  description: string;
  attributes: ProductGroupAttribute[];
  variants: ProductVariantSpec[];
  status: RecordStatus;
  createdAt: string;
}

export type PriceListType = 'Sales' | 'Purchase';

export type PriceListMethod =
  | 'Markup'
  | 'Markdown'
  | 'Custom Item Prices'
  | 'Percentage Markup'
  | 'Percentage Discount'
  | 'Custom Item Rate';

export type PricingScheme = 'Unit Pricing' | 'Volume Pricing';

export type RoundOffMethod =
  | 'None'
  | 'Nearest Whole'
  | 'Nearest 5'
  | 'Nearest 10'
  | 'Ceil Whole'
  | 'Floor Whole'
  | 'Two Decimals';

export interface VolumePricingTier {
  id: string;
  minQty: number;
  maxQty: number | null;
  unitPrice: number;
}

export interface PriceListItemRate {
  id?: string;
  productId: string;
  basePrice?: number;
  customPrice: number;
  finalPrice?: number;
  volumeTiers?: VolumePricingTier[];
}

export interface PriceList {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  priceListType: PriceListType;
  currency: string;
  pricingMethod: PriceListMethod;
  percentageValue: number;
  pricingScheme: PricingScheme;
  roundOffMethod: RoundOffMethod;
  validFrom: string;
  validTo: string;
  appliesToAll: boolean;
  selectedProductIds: string[];
  itemRates: PriceListItemRate[];
  status: RecordStatus;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  contactPerson: string;
  phone: string;
  email: string;
  isDefault: boolean;
  status: RecordStatus;
  createdAt: string;
}

export interface StockBalance {
  id: string;
  productId: string;
  warehouseId: string;
  physicalQty: number;
  reservedQty: number;
  inTransitQty: number;
  damagedQty: number;
  updatedAt: string;
}

export type TransferStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'In Transit'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export interface StockTransferLine {
  productId: string;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  transferDate: string;
  status: TransferStatus;
  notes: string;
  lines: StockTransferLine[];
  createdBy: string;
  receivedBy?: string;
  receivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type AdjustmentReason =
  | 'Damaged Stock'
  | 'Missing Stock'
  | 'Physical Count Difference'
  | 'Expired Stock'
  | 'Other Adjustments';

export interface StockAdjustment {
  id: string;
  adjustmentNumber: string;
  date: string;
  productId: string;
  warehouseId: string;
  quantityDelta: number;
  reason: AdjustmentReason;
  remarks: string;
  adjustedBy: string;
  createdAt: string;
}

export interface StockInwardRecord {
  id: string;
  inwardNumber: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  batchNumber?: string;
  serialNumber?: string;
  receivedDate: string;
  referenceDocument: string;
  remarks: string;
  recordedBy: string;
  createdAt: string;
}

export interface StockOutwardRecord {
  id: string;
  outwardNumber: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  reason: string;
  referenceDocument: string;
  outwardDate: string;
  remarks: string;
  recordedBy: string;
  createdAt: string;
}

export type LedgerTransactionType =
  | 'OPENING_STOCK'
  | 'GRN_RECEIPT'
  | 'STOCK_INWARD'
  | 'STOCK_OUTWARD'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT'
  | 'SALES_DISPATCH'
  | 'SALES_RETURN'
  | 'PURCHASE_RETURN';

export interface StockLedgerEntry {
  id: string;
  date: string;
  productId: string;
  sku: string;
  transactionType: LedgerTransactionType;
  referenceNumber: string;
  warehouseId: string;
  qtyIn: number;
  qtyOut: number;
  runningBalance: number;
  unitCost: number;
  responsibleUser: string;
  notes?: string;
}

export interface CustomerDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  dataUrl: string;
}

export interface Customer {
  id: string;
  name: string;
  salutation?: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  companyName: string;
  email: string;
  phone: string;
  workPhone?: string;
  mobile?: string;
  pan?: string;
  gstin?: string;
  currency?: string;
  paymentTerms?: string;
  priceListId?: string;
  priceListName?: string;
  documents?: CustomerDocument[];
  websiteUrl?: string;
  department?: string;
  designation?: string;
  twitterHandle?: string;
  skypeHandle?: string;
  facebookHandle?: string;
  billingAddress: string;
  shippingAddress: string;
  status: RecordStatus;
  createdAt: string;
}

export type SalesOrderStatus =
  | 'Draft'
  | 'Confirmed'
  | 'Picking'
  | 'Packed'
  | 'Partially Dispatched'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled'
  | 'Partially Fulfilled'
  | 'Fulfilled';

export type SalesOrderFulfilmentStage =
  | 'Pending Pick'
  | 'Picking'
  | 'Picked'
  | 'Packed'
  | 'Partially Dispatched'
  | 'Dispatched'
  | 'Delivered';

export type SalesOrderHistoryEventType =
  | 'Order Created'
  | 'Order Edited'
  | 'Availability Checked'
  | 'Order Confirmed'
  | 'Stock Reserved'
  | 'Picking Started'
  | 'Picking Completed'
  | 'Packing Completed'
  | 'Partially Dispatched'
  | 'Dispatched'
  | 'Delivered'
  | 'Order Cancelled'
  | 'Reservation Released'
  | 'Created'
  | 'Confirmed'
  | 'Picked'
  | 'Packed'
  | 'Cancelled'
  | 'Status Change';

export interface SalesOrderHistoryEvent {
  id: string;
  timestamp: string;
  eventType: SalesOrderHistoryEventType;
  previousStatus?: SalesOrderStatus;
  newStatus: SalesOrderStatus;
  summary: string;
  details?: string;
  performedBy: string;
}

export interface SalesOrderDispatchLine {
  lineId: string;
  productId: string;
  warehouseId: string;
  dispatchedQty: number;
}

export interface SalesDispatchRecord {
  id: string;
  dispatchNumber: string;
  salesOrderId: string;
  salesOrderNumber: string;
  warehouseId: string;
  dispatchDate: string;
  courierName: string;
  trackingNumber: string;
  remarks: string;
  lines: SalesOrderDispatchLine[];
  dispatchedBy: string;
  createdAt: string;
  idempotencyKey?: string;
}

export interface InventoryReservation {
  id: string;
  salesOrderId: string;
  salesOrderNumber: string;
  lineId: string;
  productId: string;
  warehouseId: string;
  reservedQty: number;
  consumedQty: number;
  releasedQty: number;
  status: 'Active' | 'Partially Consumed' | 'Consumed' | 'Released';
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderLine {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  pickedQty?: number;
  reservedQty: number;
  dispatchedQty: number;
  unit?: string;
  unitPrice: number;
  discountPercent: number;
  taxPercent: number;
}

export interface SalesOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  warehouseId?: string;
  customerReference?: string;
  paymentTerms?: string;
  priceListId?: string;
  priceListName?: string;
  orderDate: string;
  expectedShipmentDate: string;
  status: SalesOrderStatus;
  fulfilmentStage?: SalesOrderFulfilmentStage;
  availabilityCheckedAt?: string;
  availabilityCheckedBy?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  pickingStartedAt?: string;
  pickingStartedBy?: string;
  pickedAt?: string;
  pickedBy?: string;
  packedAt?: string;
  packedBy?: string;
  packingRemarks?: string;
  packageCount?: number;
  carrierName?: string;
  trackingNumber?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  deliveredBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  dispatches?: SalesDispatchRecord[];
  history?: SalesOrderHistoryEvent[];
  lines: SalesOrderLine[];
  notes: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  shippingCharges?: number;
  grandTotal: number;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SalesReturnLine {
  productId: string;
  warehouseId: string;
  returnedQty: number;
  condition: 'Good - Restock' | 'Damaged';
  reason: string;
}

export interface SalesReturn {
  id: string;
  returnNumber: string;
  salesOrderId: string;
  customerId: string;
  returnDate: string;
  status: 'Processed';
  lines: SalesReturnLine[];
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
  mappedProductIds: string[];
  status: RecordStatus;
  createdAt: string;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export interface PurchaseOrderLine {
  id: string;
  productId: string;
  warehouseId: string;
  orderedQty: number;
  receivedAcceptedQty: number;
  damagedQty: number;
  unitCost: number;
  taxPercent: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  priceListId?: string;
  priceListName?: string;
  orderDate: string;
  expectedDeliveryDate: string;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  notes: string;
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  createdBy: string;
  createdByRole?: UserRole;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface GrnLine {
  poLineId: string;
  productId: string;
  warehouseId: string;
  orderedQty: number;
  actualReceivedQty: number;
  damagedQty: number;
  acceptedQty: number;
  missingQty: number;
  unitCost: number;
}

export interface GoodsReceivedNote {
  id: string;
  grnNumber: string;
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  receivedDate: string;
  lines: GrnLine[];
  notes: string;
  receivedBy: string;
  createdAt: string;
}

export interface PurchaseReturnLine {
  productId: string;
  warehouseId: string;
  returnedQty: number;
  unitCost: number;
  reason: string;
}

export interface PurchaseReturn {
  id: string;
  returnNumber: string;
  purchaseOrderId?: string;
  supplierId: string;
  returnDate: string;
  lines: PurchaseReturnLine[];
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  bannerDismissed?: boolean;
  createdAt: string;
  targetRoute?: RouteId;
  targetRole?: UserRole;
  targetWarehouseId?: string;
  relatedProductId?: string;
  relatedPoId?: string;
  relatedTransferId?: string;
}

export interface ActivityLog {
  id: string;
  action: string;
  description: string;
  module: string;
  user: string;
  timestamp: string;
}

export interface InventoryAppState {
  organization: OrganizationSettings;
  users: UserProfile[];
  units: UnitItem[];
  categories: CategoryItem[];
  brands: BrandItem[];
  products: Product[];
  bundles: ProductBundle[];
  productGroups: ProductGroup[];
  priceLists: PriceList[];
  warehouses: Warehouse[];
  stockBalances: StockBalance[];
  transfers: StockTransfer[];
  adjustments: StockAdjustment[];
  inwards: StockInwardRecord[];
  outwards: StockOutwardRecord[];
  stockLedger: StockLedgerEntry[];
  customers: Customer[];
  salesOrders: SalesOrder[];
  salesDispatches?: SalesDispatchRecord[];
  inventoryReservations?: InventoryReservation[];
  salesReturns: SalesReturn[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  grns: GoodsReceivedNote[];
  purchaseReturns: PurchaseReturn[];
  notifications: AppNotification[];
  activities: ActivityLog[];
  processedIdempotencyKeys?: string[];
}
