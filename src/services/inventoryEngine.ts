import {
  ActivityLog,
  AdjustmentReason,
  AppNotification,
  GoodsReceivedNote,
  GrnLine,
  InventoryAppState,
  InventoryReservation,
  LedgerTransactionType,
  Product,
  PurchaseOrder,
  PurchaseReturn,
  SalesDispatchRecord,
  SalesOrder,
  SalesOrderHistoryEvent,
  SalesOrderStatus,
  SalesReturn,
  StockAdjustment,
  StockBalance,
  StockInwardRecord,
  StockLedgerEntry,
  StockOutwardRecord,
  StockTransfer,
  TransferStatus,
  UserRole,
} from '../types/inventory';
import { generateId, generateSequenceNumber, todayIsoDate } from '../utils/formatters';
import { syncProductBasePricesInPriceLists } from './priceListService';

export interface EngineResult<T = InventoryAppState> {
  ok: boolean;
  state: T;
  error?: string;
  message?: string;
}

export function getWarehouseBalance(
  state: InventoryAppState,
  productId: string,
  warehouseId: string
) {
  const rec = state.stockBalances.find(
    (b) => b.productId === productId && b.warehouseId === warehouseId
  );
  const physicalQty = rec?.physicalQty ?? 0;
  const reservedQty = rec?.reservedQty ?? 0;
  const inTransitQty = rec?.inTransitQty ?? 0;
  const damagedQty = rec?.damagedQty ?? 0;
  const availableQty = Math.max(0, physicalQty - reservedQty);
  return { physicalQty, reservedQty, availableQty, inTransitQty, damagedQty };
}

export function getProductStockSummary(state: InventoryAppState, productId: string) {
  const balances = state.stockBalances.filter((b) => b.productId === productId);
  const physicalQty = balances.reduce((sum, b) => sum + b.physicalQty, 0);
  const reservedQty = balances.reduce((sum, b) => sum + b.reservedQty, 0);
  const inTransitQty = balances.reduce((sum, b) => sum + b.inTransitQty, 0);
  const damagedQty = balances.reduce((sum, b) => sum + b.damagedQty, 0);
  const availableQty = Math.max(0, physicalQty - reservedQty);
  return { physicalQty, reservedQty, availableQty, inTransitQty, damagedQty };
}

function appendActivity(
  activities: ActivityLog[],
  action: string,
  description: string,
  module: string,
  user: string
): ActivityLog[] {
  const entry: ActivityLog = {
    id: generateId('ACT'),
    action,
    description,
    module,
    user,
    timestamp: new Date().toISOString(),
  };
  return [entry, ...activities].slice(0, 120);
}

function upsertStockBalance(
  balances: StockBalance[],
  productId: string,
  warehouseId: string,
  updater: (current: StockBalance) => StockBalance
): StockBalance[] {
  const idx = balances.findIndex(
    (b) => b.productId === productId && b.warehouseId === warehouseId
  );
  const now = new Date().toISOString();
  if (idx === -1) {
    const fresh: StockBalance = {
      id: generateId('STK'),
      productId,
      warehouseId,
      physicalQty: 0,
      reservedQty: 0,
      inTransitQty: 0,
      damagedQty: 0,
      updatedAt: now,
    };
    return [...balances, updater(fresh)];
  }
  const next = [...balances];
  next[idx] = { ...updater(next[idx]), updatedAt: now };
  return next;
}

function appendLedgerEntry(
  ledger: StockLedgerEntry[],
  balances: StockBalance[],
  params: {
    date: string;
    product: Product;
    transactionType: LedgerTransactionType;
    referenceNumber: string;
    warehouseId: string;
    qtyIn: number;
    qtyOut: number;
    unitCost: number;
    responsibleUser: string;
    notes?: string;
  }
): StockLedgerEntry[] {
  const bal = balances.find(
    (b) => b.productId === params.product.id && b.warehouseId === params.warehouseId
  );
  const entry: StockLedgerEntry = {
    id: generateId('LDG'),
    date: params.date,
    productId: params.product.id,
    sku: params.product.sku,
    transactionType: params.transactionType,
    referenceNumber: params.referenceNumber,
    warehouseId: params.warehouseId,
    qtyIn: params.qtyIn,
    qtyOut: params.qtyOut,
    runningBalance: bal?.physicalQty ?? 0,
    unitCost: params.unitCost,
    responsibleUser: params.responsibleUser,
    notes: params.notes,
  };
  return [entry, ...ledger];
}

export function saveProduct(
  state: InventoryAppState,
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'openingStockRecorded'> & {
    id?: string;
  },
  userName: string
): EngineResult<{ state: InventoryAppState; product: Product }> {
  const trimmedName = input.name.trim();
  const trimmedSku = input.sku.trim();
  if (!trimmedName || !trimmedSku) {
    return {
      ok: false,
      state: { state, product: input as Product },
      error: 'Product Name and SKU are mandatory.',
    };
  }

  const duplicateSku = state.products.find(
    (p) => p.sku.toLowerCase() === trimmedSku.toLowerCase() && p.id !== input.id
  );
  if (duplicateSku) {
    return {
      ok: false,
      state: { state, product: input as Product },
      error: `SKU "${trimmedSku}" already exists in the organization.`,
    };
  }

  const now = new Date().toISOString();
  const isTrackedGoods = input.productType === 'Goods' && input.trackInventory;
  const existing = input.id ? state.products.find((p) => p.id === input.id) : undefined;

  const savedProduct: Product = {
    ...input,
    id: existing ? existing.id : generateId('PRD'),
    name: trimmedName,
    sku: trimmedSku,
    trackInventory: isTrackedGoods,
    openingWarehouseId: existing?.openingWarehouseId,
    openingStockRecorded: existing?.openingStockRecorded ?? false,
    openingStockQty: existing?.openingStockQty ?? 0,
    openingStockRate: existing?.openingStockRate ?? 0,
    openingStockValue: existing?.openingStockValue ?? 0,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };

  const nextProducts = existing
    ? state.products.map((p) => (p.id === existing.id ? savedProduct : p))
    : [savedProduct, ...state.products];

  const nextPriceLists = syncProductBasePricesInPriceLists(state.priceLists, savedProduct);

  const nextActivities = appendActivity(
    state.activities,
    existing ? 'Product updated' : 'Product created',
    `${existing ? 'Updated' : 'Created'} ${savedProduct.name} (${savedProduct.sku}).`,
    'Product Master',
    userName
  );

  const newPoProductNotification: AppNotification | null =
    !existing && savedProduct.productType === 'Goods' && savedProduct.status === 'Active'
      ? {
          id: generateId('NOTIF'),
          title: 'New Product Ready for Purchase Order',
          message: `${savedProduct.name} (${savedProduct.sku}) was added to Product Catalogue and is fetched into Purchase Orders automatically.`,
          type: 'info',
          read: false,
          bannerDismissed: false,
          createdAt: now,
          targetRoute: 'purchase-orders',
          relatedProductId: savedProduct.id,
        }
      : null;

  const nextNotifications = newPoProductNotification
    ? [newPoProductNotification, ...state.notifications]
    : state.notifications;

  return {
    ok: true,
    state: {
      state: {
        ...state,
        products: nextProducts,
        priceLists: nextPriceLists,
        notifications: nextNotifications,
        activities: nextActivities,
      },
      product: savedProduct,
    },
    message: existing
      ? `Product "${savedProduct.name}" updated.`
      : newPoProductNotification
        ? `Product "${savedProduct.name}" added to catalogue and synced to Purchase Orders automatically.`
        : `Product "${savedProduct.name}" added to catalogue.`,
  };
}

export function recordStockInward(
  state: InventoryAppState,
  input: {
    productId: string;
    warehouseId: string;
    quantity: number;
    unitCost: number;
    batchNumber?: string;
    serialNumber?: string;
    receivedDate: string;
    referenceDocument: string;
    remarks: string;
  },
  userName: string
): EngineResult {
  const product = state.products.find((p) => p.id === input.productId);
  if (!product || !product.trackInventory) {
    return { ok: false, state, error: 'Select an inventory-tracked product.' };
  }
  if (!input.warehouseId) {
    return { ok: false, state, error: 'Select a destination warehouse.' };
  }
  if (input.quantity <= 0) {
    return { ok: false, state, error: 'Received quantity must be greater than zero.' };
  }

  const inwardNumber = generateSequenceNumber('INW', state.inwards.length);
  const record: StockInwardRecord = {
    id: generateId('INW'),
    inwardNumber,
    ...input,
    recordedBy: userName,
    createdAt: new Date().toISOString(),
  };

  const nextBalances = upsertStockBalance(
    state.stockBalances,
    input.productId,
    input.warehouseId,
    (b) => ({ ...b, physicalQty: b.physicalQty + input.quantity })
  );

  const nextLedger = appendLedgerEntry(state.stockLedger, nextBalances, {
    date: input.receivedDate,
    product,
    transactionType: 'STOCK_INWARD',
    referenceNumber: inwardNumber,
    warehouseId: input.warehouseId,
    qtyIn: input.quantity,
    qtyOut: 0,
    unitCost: input.unitCost || product.costPrice,
    responsibleUser: userName,
    notes: `${input.referenceDocument}${input.remarks ? ` · ${input.remarks}` : ''}`,
  });

  const whName = state.warehouses.find((w) => w.id === input.warehouseId)?.name || 'Warehouse';
  const nextActivities = appendActivity(
    state.activities,
    'Stock inward recorded',
    `${inwardNumber}: +${input.quantity} ${product.unit} of ${product.sku} into ${whName}.`,
    'Inventory',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      inwards: [record, ...state.inwards],
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      activities: nextActivities,
    },
    message: `Stock inward ${inwardNumber} recorded.`,
  };
}

export function recordStockOutward(
  state: InventoryAppState,
  input: {
    productId: string;
    warehouseId: string;
    quantity: number;
    reason: string;
    referenceDocument: string;
    outwardDate: string;
    remarks: string;
  },
  userName: string
): EngineResult {
  const product = state.products.find((p) => p.id === input.productId);
  if (!product || !product.trackInventory) {
    return { ok: false, state, error: 'Select an inventory-tracked product.' };
  }
  if (!input.warehouseId) {
    return { ok: false, state, error: 'Select a warehouse.' };
  }
  if (input.quantity <= 0) {
    return { ok: false, state, error: 'Quantity must be greater than zero.' };
  }

  const bal = getWarehouseBalance(state, input.productId, input.warehouseId);
  if (!state.organization.allowNegativeStock && bal.availableQty < input.quantity) {
    return {
      ok: false,
      state,
      error: `Insufficient available stock (${bal.availableQty} available in selected warehouse).`,
    };
  }

  const outwardNumber = generateSequenceNumber('OUT', state.outwards.length);
  const record: StockOutwardRecord = {
    id: generateId('OUT'),
    outwardNumber,
    ...input,
    recordedBy: userName,
    createdAt: new Date().toISOString(),
  };

  const nextBalances = upsertStockBalance(
    state.stockBalances,
    input.productId,
    input.warehouseId,
    (b) => ({ ...b, physicalQty: Math.max(0, b.physicalQty - input.quantity) })
  );

  const nextLedger = appendLedgerEntry(state.stockLedger, nextBalances, {
    date: input.outwardDate,
    product,
    transactionType: 'STOCK_OUTWARD',
    referenceNumber: outwardNumber,
    warehouseId: input.warehouseId,
    qtyIn: 0,
    qtyOut: input.quantity,
    unitCost: product.costPrice,
    responsibleUser: userName,
    notes: `${input.reason}${input.remarks ? ` · ${input.remarks}` : ''}`,
  });

  const whName = state.warehouses.find((w) => w.id === input.warehouseId)?.name || 'Warehouse';
  const nextActivities = appendActivity(
    state.activities,
    'Stock outward recorded',
    `${outwardNumber}: -${input.quantity} ${product.unit} of ${product.sku} from ${whName} (${input.reason}).`,
    'Inventory',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      outwards: [record, ...state.outwards],
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      activities: nextActivities,
    },
    message: `Stock outward ${outwardNumber} recorded.`,
  };
}

export function recordStockAdjustment(
  state: InventoryAppState,
  input: {
    date: string;
    productId: string;
    warehouseId: string;
    quantityDelta: number;
    reason: AdjustmentReason;
    remarks: string;
  },
  userName: string
): EngineResult {
  const product = state.products.find((p) => p.id === input.productId);
  if (!product || !product.trackInventory) {
    return { ok: false, state, error: 'Select an inventory-tracked product.' };
  }
  if (!input.warehouseId) {
    return { ok: false, state, error: 'Select a warehouse.' };
  }
  if (input.quantityDelta === 0) {
    return { ok: false, state, error: 'Adjustment quantity cannot be zero.' };
  }
  if (!input.reason) {
    return { ok: false, state, error: 'Adjustment reason is required.' };
  }

  const bal = getWarehouseBalance(state, input.productId, input.warehouseId);
  if (
    input.quantityDelta < 0 &&
    !state.organization.allowNegativeStock &&
    bal.availableQty < Math.abs(input.quantityDelta)
  ) {
    return {
      ok: false,
      state,
      error: `Cannot reduce below reserved/available stock (${bal.availableQty} available).`,
    };
  }

  const adjustmentNumber = generateSequenceNumber('ADJ', state.adjustments.length);
  const record: StockAdjustment = {
    id: generateId('ADJ'),
    adjustmentNumber,
    ...input,
    adjustedBy: userName,
    createdAt: new Date().toISOString(),
  };

  const nextBalances = upsertStockBalance(
    state.stockBalances,
    input.productId,
    input.warehouseId,
    (b) => ({
      ...b,
      physicalQty: Math.max(0, b.physicalQty + input.quantityDelta),
      damagedQty:
        input.reason === 'Damaged Stock' && input.quantityDelta < 0
          ? b.damagedQty + Math.abs(input.quantityDelta)
          : b.damagedQty,
    })
  );

  const nextLedger = appendLedgerEntry(state.stockLedger, nextBalances, {
    date: input.date,
    product,
    transactionType: 'ADJUSTMENT',
    referenceNumber: adjustmentNumber,
    warehouseId: input.warehouseId,
    qtyIn: input.quantityDelta > 0 ? input.quantityDelta : 0,
    qtyOut: input.quantityDelta < 0 ? Math.abs(input.quantityDelta) : 0,
    unitCost: product.costPrice,
    responsibleUser: userName,
    notes: `${input.reason}${input.remarks ? ` · ${input.remarks}` : ''}`,
  });

  const nextActivities = appendActivity(
    state.activities,
    'Inventory adjusted',
    `${adjustmentNumber}: ${input.quantityDelta > 0 ? '+' : ''}${input.quantityDelta} ${product.unit} of ${product.sku} (${input.reason}).`,
    'Inventory',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      adjustments: [record, ...state.adjustments],
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      activities: nextActivities,
    },
    message: `Adjustment ${adjustmentNumber} posted to stock ledger.`,
  };
}

export function createStockTransfer(
  state: InventoryAppState,
  input: {
    sourceWarehouseId: string;
    destinationWarehouseId: string;
    transferDate: string;
    notes: string;
    lines: { productId: string; requestedQty: number }[];
    submitForApproval?: boolean;
    dispatchImmediately?: boolean;
  },
  userName: string
): EngineResult {
  if (!input.sourceWarehouseId || !input.destinationWarehouseId) {
    return { ok: false, state, error: 'Select both source and destination warehouses.' };
  }
  if (input.sourceWarehouseId === input.destinationWarehouseId) {
    return { ok: false, state, error: 'Source and destination warehouses must be different.' };
  }
  if (input.lines.length === 0 || input.lines.some((l) => !l.productId || l.requestedQty <= 0)) {
    return { ok: false, state, error: 'Select a product and enter quantity > 0 for every line.' };
  }

  for (const line of input.lines) {
    const bal = getWarehouseBalance(state, line.productId, input.sourceWarehouseId);
    if (bal.availableQty < line.requestedQty) {
      const prod = state.products.find((p) => p.id === line.productId);
      return {
        ok: false,
        state,
        error: `Insufficient available stock for ${prod?.sku ?? 'item'} at source warehouse (${bal.availableQty} available).`,
      };
    }
  }

  const transferNumber = generateSequenceNumber('ST', state.transfers.length);
  const initialStatus: TransferStatus = input.dispatchImmediately
    ? 'Approved'
    : input.submitForApproval
      ? 'Pending Approval'
      : 'Draft';

  const transfer: StockTransfer = {
    id: generateId('TRF'),
    transferNumber,
    sourceWarehouseId: input.sourceWarehouseId,
    destinationWarehouseId: input.destinationWarehouseId,
    transferDate: input.transferDate,
    status: initialStatus,
    notes: input.notes,
    lines: input.lines.map((l) => ({
      productId: l.productId,
      requestedQty: l.requestedQty,
      dispatchedQty: 0,
      receivedQty: 0,
    })),
    createdBy: userName,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const nextActivities = appendActivity(
    state.activities,
    'Stock transfer created',
    `${transferNumber} created (${transfer.status}).`,
    'Inventory',
    userName
  );

  const createdState: InventoryAppState = {
    ...state,
    transfers: [transfer, ...state.transfers],
    activities: nextActivities,
  };

  if (input.dispatchImmediately) {
    return transitionStockTransfer(createdState, transfer.id, 'DISPATCH', userName);
  }

  return {
    ok: true,
    state: createdState,
    message: `Stock transfer ${transferNumber} created.`,
  };
}

export function transitionStockTransfer(
  state: InventoryAppState,
  transferId: string,
  action: 'SUBMIT' | 'APPROVE' | 'APPROVE_AND_DISPATCH' | 'DISPATCH' | 'RECEIVE' | 'CANCEL',
  userName: string,
  receivedQuantities?: Record<string, number>
): EngineResult {
  const trf = state.transfers.find((t) => t.id === transferId);
  if (!trf) return { ok: false, state, error: 'Transfer not found.' };

  let nextBalances = [...state.stockBalances];
  let nextLedger = [...state.stockLedger];
  let nextOutwards = [...state.outwards];
  let nextInwards = [...state.inwards];
  let nextNotifications = [...state.notifications];
  let nextStatus: TransferStatus = trf.status;
  let nextLines = trf.lines.map((l) => ({ ...l }));
  let receivedBy = trf.receivedBy;
  let receivedAt = trf.receivedAt;
  const srcName =
    state.warehouses.find((w) => w.id === trf.sourceWarehouseId)?.name ?? trf.sourceWarehouseId;
  const destName =
    state.warehouses.find((w) => w.id === trf.destinationWarehouseId)?.name ??
    trf.destinationWarehouseId;

  if (action === 'SUBMIT') {
    if (trf.status !== 'Draft') return { ok: false, state, error: 'Only drafts can be submitted.' };
    nextStatus = 'Pending Approval';
  } else if (action === 'APPROVE') {
    if (trf.status !== 'Pending Approval' && trf.status !== 'Draft') {
      return { ok: false, state, error: 'Transfer cannot be approved in current status.' };
    }
    nextStatus = 'Approved';
  } else if (action === 'DISPATCH' || action === 'APPROVE_AND_DISPATCH') {
    if (action === 'DISPATCH' && trf.status !== 'Approved') {
      return { ok: false, state, error: 'Transfer must be approved before dispatch.' };
    }
    if (
      action === 'APPROVE_AND_DISPATCH' &&
      trf.status !== 'Pending Approval' &&
      trf.status !== 'Draft' &&
      trf.status !== 'Approved'
    ) {
      return { ok: false, state, error: 'Transfer cannot be dispatched in current status.' };
    }
    for (const line of nextLines) {
      const bal = getWarehouseBalance(state, line.productId, trf.sourceWarehouseId);
      if (bal.availableQty < line.requestedQty) {
        const prod = state.products.find((p) => p.id === line.productId);
        return {
          ok: false,
          state,
          error: `Insufficient available stock for ${prod?.sku ?? 'item'} to dispatch (${bal.availableQty} available).`,
        };
      }
    }
    const newOutwards: StockOutwardRecord[] = [];
    const dispatchDate = todayIsoDate();
    const nowIso = new Date().toISOString();
    let totalDispatched = 0;

    for (const line of nextLines) {
      const prod = state.products.find((p) => p.id === line.productId);
      if (!prod) continue;
      line.dispatchedQty = line.requestedQty;
      totalDispatched += line.dispatchedQty;
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        trf.sourceWarehouseId,
        (b) => ({ ...b, physicalQty: Math.max(0, b.physicalQty - line.dispatchedQty) })
      );
      // Add to destination inTransit ONLY (not physical/available until received!)
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        trf.destinationWarehouseId,
        (b) => ({ ...b, inTransitQty: b.inTransitQty + line.dispatchedQty })
      );
      nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
        date: dispatchDate,
        product: prod,
        transactionType: 'TRANSFER_OUT',
        referenceNumber: trf.transferNumber,
        warehouseId: trf.sourceWarehouseId,
        qtyIn: 0,
        qtyOut: line.dispatchedQty,
        unitCost: prod.costPrice,
        responsibleUser: userName,
        notes: `Dispatched to ${destName} (In Transit)`,
      });
      if (line.dispatchedQty > 0) {
        newOutwards.push({
          id: generateId('OUT'),
          outwardNumber: generateSequenceNumber('OUT', nextOutwards.length + newOutwards.length),
          productId: line.productId,
          warehouseId: trf.sourceWarehouseId,
          quantity: line.dispatchedQty,
          reason: 'Warehouse Transfer',
          referenceDocument: `${trf.transferNumber} → ${destName}`,
          outwardDate: dispatchDate,
          remarks: trf.notes?.trim() || `Transferred from ${srcName} to ${destName}`,
          recordedBy: userName,
          createdAt: nowIso,
        });
      }
    }
    if (newOutwards.length > 0) {
      nextOutwards = [...newOutwards, ...nextOutwards];
    }
    const incomingTransferNotif: AppNotification = {
      id: generateId('NOTIF'),
      title: 'Incoming Stock Transfer',
      message: `${trf.transferNumber} dispatched from ${srcName} to ${destName} (${totalDispatched} units). Accept Stock Received to add stock to ${destName}.`,
      type: 'info',
      read: false,
      bannerDismissed: false,
      createdAt: nowIso,
      targetRoute: 'stock-transfers',
      targetWarehouseId: trf.destinationWarehouseId,
      relatedTransferId: trf.id,
    };
    nextNotifications = [incomingTransferNotif, ...nextNotifications];
    nextStatus = 'In Transit';
  } else if (action === 'RECEIVE') {
    if (trf.status !== 'In Transit' && trf.status !== 'Partially Received') {
      return { ok: false, state, error: 'Only in-transit transfers can be received.' };
    }
    let anyRemaining = false;
    let totalReceivedNow = 0;
    const receiveDate = todayIsoDate();
    const nowIso = new Date().toISOString();

    for (const line of nextLines) {
      const pendingToReceive = line.dispatchedQty - line.receivedQty;
      if (pendingToReceive <= 0) continue;
      const qtyNow =
        receivedQuantities && receivedQuantities[line.productId] !== undefined
          ? Math.min(pendingToReceive, Math.max(0, receivedQuantities[line.productId]))
          : pendingToReceive;

      if (qtyNow > 0) {
        totalReceivedNow += qtyNow;
        line.receivedQty += qtyNow;
        const prod = state.products.find((p) => p.id === line.productId);
        nextBalances = upsertStockBalance(
          nextBalances,
          line.productId,
          trf.destinationWarehouseId,
          (b) => ({
            ...b,
            inTransitQty: Math.max(0, b.inTransitQty - qtyNow),
            physicalQty: b.physicalQty + qtyNow,
          })
        );
        if (prod) {
          nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
            date: receiveDate,
            product: prod,
            transactionType: 'TRANSFER_IN',
            referenceNumber: trf.transferNumber,
            warehouseId: trf.destinationWarehouseId,
            qtyIn: qtyNow,
            qtyOut: 0,
            unitCost: prod.costPrice,
            responsibleUser: userName,
            notes: `Stock received from ${srcName} at ${destName}`,
          });
        }
        nextInwards.unshift({
          id: generateId('INW'),
          inwardNumber: generateSequenceNumber('INW', nextInwards.length),
          productId: line.productId,
          warehouseId: trf.destinationWarehouseId,
          quantity: qtyNow,
          unitCost: prod?.costPrice ?? 0,
          receivedDate: receiveDate,
          referenceDocument: `${trf.transferNumber} ← ${srcName}`,
          remarks: trf.notes?.trim() || `Accepted stock transfer from ${srcName} to ${destName}`,
          recordedBy: userName,
          createdAt: nowIso,
        });
      }
      if (line.receivedQty < line.dispatchedQty) {
        anyRemaining = true;
      }
    }

    if (totalReceivedNow === 0) {
      return { ok: false, state, error: 'Enter at least 1 unit received to confirm receipt.' };
    }
    receivedBy = userName;
    receivedAt = nowIso;
    nextStatus = anyRemaining ? 'Partially Received' : 'Received';
    if (!anyRemaining) {
      nextNotifications = nextNotifications.map((n) =>
        n.relatedTransferId === trf.id ? { ...n, read: true, bannerDismissed: true } : n
      );
    }
  } else if (action === 'CANCEL') {
    if (trf.status === 'Received' || trf.status === 'Cancelled') {
      return { ok: false, state, error: 'Completed or already cancelled transfers cannot be cancelled.' };
    }
    // If dispatched/in-transit, return remaining unreceived transit stock back to source
    if (trf.status === 'In Transit' || trf.status === 'Partially Received') {
      for (const line of nextLines) {
        const unreceived = line.dispatchedQty - line.receivedQty;
        if (unreceived > 0) {
          const prod = state.products.find((p) => p.id === line.productId);
          nextBalances = upsertStockBalance(
            nextBalances,
            line.productId,
            trf.destinationWarehouseId,
            (b) => ({ ...b, inTransitQty: Math.max(0, b.inTransitQty - unreceived) })
          );
          nextBalances = upsertStockBalance(
            nextBalances,
            line.productId,
            trf.sourceWarehouseId,
            (b) => ({ ...b, physicalQty: b.physicalQty + unreceived })
          );
          if (prod) {
            nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
              date: todayIsoDate(),
              product: prod,
              transactionType: 'TRANSFER_IN',
              referenceNumber: `${trf.transferNumber}-REV`,
              warehouseId: trf.sourceWarehouseId,
              qtyIn: unreceived,
              qtyOut: 0,
              unitCost: prod.costPrice,
              responsibleUser: userName,
              notes: 'Reversed cancelled in-transit transfer',
            });
          }
        }
      }
      nextOutwards = nextOutwards.flatMap((o) => {
        if (o.warehouseId !== trf.sourceWarehouseId || !o.referenceDocument.startsWith(trf.transferNumber)) {
          return [o];
        }
        const matchedLine = nextLines.find((l) => l.productId === o.productId);
        if (!matchedLine || matchedLine.receivedQty <= 0) return [];
        return [{ ...o, quantity: matchedLine.receivedQty }];
      });
    }
    nextNotifications = nextNotifications.map((n) =>
      n.relatedTransferId === trf.id ? { ...n, read: true, bannerDismissed: true } : n
    );
    nextStatus = 'Cancelled';
  }

  const updated: StockTransfer = {
    ...trf,
    status: nextStatus,
    lines: nextLines,
    receivedBy,
    receivedAt,
    updatedAt: new Date().toISOString(),
  };

  const isDispatchedNow = action === 'DISPATCH' || action === 'APPROVE_AND_DISPATCH';
  const nextActivities = appendActivity(
    state.activities,
    `Stock transfer ${nextStatus.toLowerCase()}`,
    isDispatchedNow
      ? `${trf.transferNumber} dispatched to ${destName} and synced to Stock Outward.`
      : action === 'RECEIVE'
      ? `${trf.transferNumber} accepted as Stock Received at ${destName} and fetched to Stock Inward.`
      : `${trf.transferNumber} status changed to ${nextStatus}.`,
    'Inventory',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      transfers: state.transfers.map((t) => (t.id === transferId ? updated : t)),
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      outwards: nextOutwards,
      inwards: nextInwards,
      notifications: nextNotifications,
      activities: nextActivities,
    },
    message: isDispatchedNow
      ? `Transfer ${trf.transferNumber} dispatched to ${destName} and fetched to destination Warehouse Staff.`
      : action === 'RECEIVE'
      ? `Stock received for ${trf.transferNumber} at ${destName} and fetched to warehouse & Stock Inward.`
      : `Transfer ${trf.transferNumber} is now ${nextStatus}.`,
  };
}

export function updateStockTransfer(
  state: InventoryAppState,
  transferId: string,
  input: {
    sourceWarehouseId: string;
    destinationWarehouseId: string;
    transferDate: string;
    notes: string;
    lines: { productId: string; requestedQty: number }[];
    submitForApproval?: boolean;
    dispatchImmediately?: boolean;
  },
  userName: string
): EngineResult {
  const existing = state.transfers.find((t) => t.id === transferId);
  if (!existing) {
    return { ok: false, state, error: 'Stock transfer not found.' };
  }
  if (existing.status !== 'Draft') {
    return { ok: false, state, error: 'Only Draft stock transfers can be edited.' };
  }
  if (!input.sourceWarehouseId || !input.destinationWarehouseId) {
    return { ok: false, state, error: 'Select both source and destination warehouses.' };
  }
  if (input.sourceWarehouseId === input.destinationWarehouseId) {
    return { ok: false, state, error: 'Source and destination warehouses must be different.' };
  }
  if (input.lines.length === 0 || input.lines.some((l) => !l.productId || l.requestedQty <= 0)) {
    return { ok: false, state, error: 'Select a product and enter quantity > 0 for every line.' };
  }

  for (const line of input.lines) {
    const bal = getWarehouseBalance(state, line.productId, input.sourceWarehouseId);
    if (bal.availableQty < line.requestedQty) {
      const prod = state.products.find((p) => p.id === line.productId);
      return {
        ok: false,
        state,
        error: `Insufficient available stock for ${prod?.sku ?? 'item'} at source warehouse (${bal.availableQty} available).`,
      };
    }
  }

  const nextStatus: TransferStatus = input.dispatchImmediately
    ? 'Approved'
    : input.submitForApproval
      ? 'Pending Approval'
      : 'Draft';
  const updated: StockTransfer = {
    ...existing,
    sourceWarehouseId: input.sourceWarehouseId,
    destinationWarehouseId: input.destinationWarehouseId,
    transferDate: input.transferDate,
    status: nextStatus,
    notes: input.notes,
    lines: input.lines.map((l) => ({
      productId: l.productId,
      requestedQty: l.requestedQty,
      dispatchedQty: 0,
      receivedQty: 0,
    })),
    updatedAt: new Date().toISOString(),
  };

  const nextActivities = appendActivity(
    state.activities,
    'Stock transfer updated',
    `${existing.transferNumber} updated (${nextStatus}).`,
    'Inventory',
    userName
  );

  const updatedState: InventoryAppState = {
    ...state,
    transfers: state.transfers.map((t) => (t.id === transferId ? updated : t)),
    activities: nextActivities,
  };

  if (input.dispatchImmediately) {
    return transitionStockTransfer(updatedState, transferId, 'DISPATCH', userName);
  }

  return {
    ok: true,
    state: updatedState,
    message: `Stock transfer ${existing.transferNumber} updated.`,
  };
}

export function deleteStockTransfer(
  state: InventoryAppState,
  transferId: string,
  userName: string
): EngineResult {
  const existing = state.transfers.find((t) => t.id === transferId);
  if (!existing) {
    return { ok: false, state, error: 'Stock transfer not found.' };
  }
  if (existing.status !== 'Draft' && existing.status !== 'Cancelled') {
    return {
      ok: false,
      state,
      error: 'Only Draft or Cancelled stock transfers can be deleted.',
    };
  }

  const nextActivities = appendActivity(
    state.activities,
    'Stock transfer deleted',
    `${existing.transferNumber} deleted.`,
    'Inventory',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      transfers: state.transfers.filter((t) => t.id !== transferId),
      activities: nextActivities,
    },
    message: `Stock transfer ${existing.transferNumber} deleted.`,
  };
}

export function createPurchaseOrder(
  state: InventoryAppState,
  input: {
    supplierId: string;
    priceListId?: string;
    priceListName?: string;
    orderDate: string;
    expectedDeliveryDate: string;
    notes: string;
    approveImmediately?: boolean;
    createdByRole?: UserRole;
    lines: {
      productId: string;
      warehouseId: string;
      orderedQty: number;
      unitCost: number;
      taxPercent: number;
    }[];
  },
  userName: string
): EngineResult {
  if (!input.supplierId || input.lines.length === 0) {
    return { ok: false, state, error: 'Select a supplier and add at least one product line.' };
  }
  if (input.lines.some((l) => !l.productId || !l.warehouseId || l.orderedQty <= 0)) {
    return {
      ok: false,
      state,
      error: 'Select a product, destination warehouse, and quantity > 0 for every line.',
    };
  }
  const subtotal = input.lines.reduce((s, l) => s + l.orderedQty * l.unitCost, 0);
  const taxTotal = input.lines.reduce(
    (s, l) => s + (l.orderedQty * l.unitCost * l.taxPercent) / 100,
    0
  );
  const poNumber = generateSequenceNumber('PO', state.purchaseOrders.length);
  const creatorRole = input.createdByRole ?? 'Admin';
  // Admin-created POs always require Manager acceptance before fetching into GRN
  const shouldApproveNow = Boolean(input.approveImmediately && creatorRole !== 'Admin');
  const nowIso = new Date().toISOString();

  const po: PurchaseOrder = {
    id: generateId('PO'),
    poNumber,
    supplierId: input.supplierId,
    priceListId: input.priceListId,
    priceListName: input.priceListName,
    orderDate: input.orderDate,
    expectedDeliveryDate: input.expectedDeliveryDate,
    status: shouldApproveNow ? 'Approved' : 'Pending Approval',
    lines: input.lines.map((l) => ({
      id: generateId('POL'),
      ...l,
      receivedAcceptedQty: 0,
      damagedQty: 0,
    })),
    notes: input.notes,
    subtotal,
    taxTotal,
    grandTotal: subtotal + taxTotal,
    createdBy: userName,
    createdByRole: creatorRole,
    approvedBy: shouldApproveNow ? userName : undefined,
    approvedAt: shouldApproveNow ? nowIso : undefined,
    createdAt: nowIso,
  };

  const supplierName =
    state.suppliers.find((s) => s.id === input.supplierId)?.name || 'Supplier';
  const nextActivities = appendActivity(
    state.activities,
    'Purchase order created',
    shouldApproveNow
      ? `${poNumber} created for ${supplierName} (Approved) and fetched to GRN.`
      : `${poNumber} created for ${supplierName} (Pending Approval) and sent to Manager for acceptance.`,
    'Purchases',
    userName
  );

  const followUpNotification: AppNotification = shouldApproveNow
    ? {
        id: generateId('NOTIF'),
        title: 'New GRN Ready',
        message: `${poNumber} approved by ${userName} for ${supplierName} is fetched to GRN for stock receipt.`,
        type: 'info',
        read: false,
        bannerDismissed: false,
        createdAt: nowIso,
        targetRoute: 'grn',
        targetRole: 'Inventory Manager',
        relatedPoId: po.id,
      }
    : {
        id: generateId('NOTIF'),
        title: 'PO Awaiting Manager Acceptance',
        message: `${poNumber} created by ${userName} for ${supplierName} awaits Manager acceptance before GRN.`,
        type: 'warning',
        read: false,
        bannerDismissed: false,
        createdAt: nowIso,
        targetRoute: 'purchase-orders',
        targetRole: 'Inventory Manager',
        relatedPoId: po.id,
      };

  const orderedProductIds = new Set(input.lines.map((l) => l.productId));
  const updatedNotifications = state.notifications.map((n) =>
    (!n.read || !n.bannerDismissed) &&
    n.targetRoute === 'purchase-orders' &&
    n.relatedProductId &&
    orderedProductIds.has(n.relatedProductId)
      ? { ...n, read: true, bannerDismissed: true }
      : n
  );

  return {
    ok: true,
    state: {
      ...state,
      purchaseOrders: [po, ...state.purchaseOrders],
      notifications: [followUpNotification, ...updatedNotifications],
      activities: nextActivities,
    },
    message: shouldApproveNow
      ? `Purchase Order ${poNumber} approved and fetched to GRN.`
      : `Purchase Order ${poNumber} created and sent to Manager for acceptance.`,
  };
}

export function approvePurchaseOrder(
  state: InventoryAppState,
  poId: string,
  userName: string,
  userRole?: UserRole
): EngineResult {
  const po = state.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    return { ok: false, state, error: 'Purchase Order not found.' };
  }
  if (po.status !== 'Draft' && po.status !== 'Pending Approval') {
    return {
      ok: false,
      state,
      error: `Purchase Order ${po.poNumber} is already in "${po.status}" status.`,
    };
  }
  if (userRole && userRole !== 'Inventory Manager') {
    return {
      ok: false,
      state,
      error: 'Only Inventory Manager can accept pending Purchase Orders to generate GRN.',
    };
  }

  const nowIso = new Date().toISOString();
  const supplierName =
    state.suppliers.find((s) => s.id === po.supplierId)?.name || 'Supplier';

  const updatedPo: PurchaseOrder = {
    ...po,
    status: 'Approved',
    approvedBy: userName,
    approvedAt: nowIso,
  };

  const newGrnNotification: AppNotification = {
    id: generateId('NOTIF'),
    title: 'New GRN Ready',
    message: `${po.poNumber} accepted by ${userName} for ${supplierName} is fetched to Manager GRN for stock receipt.`,
    type: 'info',
    read: false,
    bannerDismissed: false,
    createdAt: nowIso,
    targetRoute: 'grn',
    targetRole: 'Inventory Manager',
    relatedPoId: po.id,
  };

  const updatedNotifications = state.notifications.map((n) =>
    n.targetRoute === 'purchase-orders' && n.relatedPoId === po.id
      ? { ...n, read: true, bannerDismissed: true }
      : n
  );

  const nextActivities = appendActivity(
    state.activities,
    'Purchase order accepted',
    `${po.poNumber} accepted by ${userName} and fetched to Manager GRN.`,
    'Purchases',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      purchaseOrders: state.purchaseOrders.map((p) => (p.id === po.id ? updatedPo : p)),
      notifications: [newGrnNotification, ...updatedNotifications],
      activities: nextActivities,
    },
    message: `${po.poNumber} accepted by Manager and fetched to GRN.`,
  };
}

export function recordGrnReceipt(
  state: InventoryAppState,
  input: {
    purchaseOrderId: string;
    receivedDate: string;
    notes: string;
    lines: {
      poLineId: string;
      actualReceivedQty: number;
      damagedQty: number;
    }[];
  },
  userName: string
): EngineResult {
  const po = state.purchaseOrders.find((p) => p.id === input.purchaseOrderId);
  if (!po) return { ok: false, state, error: 'Purchase Order not found.' };
  if (
    po.status === 'Cancelled' ||
    po.status === 'Received' ||
    po.status === 'Draft' ||
    po.status === 'Pending Approval'
  ) {
    return {
      ok: false,
      state,
      error:
        po.status === 'Pending Approval'
          ? 'Purchase Order must be accepted by Manager before GRN receiving.'
          : `Cannot receive goods for PO in "${po.status}" status.`,
    };
  }

  let nextBalances = [...state.stockBalances];
  let nextLedger = [...state.stockLedger];
  const grnLines: GrnLine[] = [];
  const newInwards: StockInwardRecord[] = [];
  let totalAcceptedNow = 0;
  const grnNumber = generateSequenceNumber('GRN', state.grns.length);
  const nowIso = new Date().toISOString();

  const updatedPoLines = po.lines.map((poLine) => {
    const submission = input.lines.find((l) => l.poLineId === poLine.id);
    if (!submission) return poLine;

    const remainingOrdered = Math.max(
      0,
      poLine.orderedQty - poLine.receivedAcceptedQty - poLine.damagedQty
    );
    const actual = Math.max(0, Math.min(remainingOrdered, submission.actualReceivedQty));
    const damaged = Math.max(0, Math.min(actual, submission.damagedQty));
    const accepted = actual - damaged;
    const missing = Math.max(0, remainingOrdered - actual);

    if (actual > 0) {
      totalAcceptedNow += accepted;
      const prod = state.products.find((p) => p.id === poLine.productId);
      // Update inventory ONLY with accepted quantities
      if (prod && prod.trackInventory) {
        nextBalances = upsertStockBalance(
          nextBalances,
          poLine.productId,
          poLine.warehouseId,
          (b) => ({
            ...b,
            physicalQty: b.physicalQty + accepted,
            damagedQty: b.damagedQty + damaged,
          })
        );
        if (accepted > 0) {
          nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
            date: input.receivedDate,
            product: prod,
            transactionType: 'GRN_RECEIPT',
            referenceNumber: grnNumber,
            warehouseId: poLine.warehouseId,
            qtyIn: accepted,
            qtyOut: 0,
            unitCost: poLine.unitCost,
            responsibleUser: userName,
            notes: `GRN against ${po.poNumber} (Damaged: ${damaged}, Missing: ${missing})`,
          });
        }
      }

      if (accepted > 0) {
        newInwards.push({
          id: generateId('INW'),
          inwardNumber: generateSequenceNumber('INW', state.inwards.length + newInwards.length),
          productId: poLine.productId,
          warehouseId: poLine.warehouseId,
          quantity: accepted,
          unitCost: poLine.unitCost,
          receivedDate: input.receivedDate,
          referenceDocument: `${grnNumber} (${po.poNumber})`,
          remarks: input.notes.trim() || `Auto-fetched from accepted ${grnNumber}`,
          recordedBy: userName,
          createdAt: nowIso,
        });
      }

      grnLines.push({
        poLineId: poLine.id,
        productId: poLine.productId,
        warehouseId: poLine.warehouseId,
        orderedQty: remainingOrdered,
        actualReceivedQty: actual,
        damagedQty: damaged,
        acceptedQty: accepted,
        missingQty: missing,
        unitCost: poLine.unitCost,
      });
    }

    return {
      ...poLine,
      receivedAcceptedQty: poLine.receivedAcceptedQty + accepted,
      damagedQty: poLine.damagedQty + damaged,
    };
  });

  if (grnLines.length === 0) {
    return {
      ok: false,
      state,
      error: 'Enter actual received quantities for at least one line item.',
    };
  }

  const grn: GoodsReceivedNote = {
    id: generateId('GRN'),
    grnNumber,
    purchaseOrderId: po.id,
    poNumber: po.poNumber,
    supplierId: po.supplierId,
    receivedDate: input.receivedDate,
    lines: grnLines,
    notes: input.notes,
    receivedBy: userName,
    createdAt: nowIso,
  };

  const allFulfilled = updatedPoLines.every(
    (l) => l.receivedAcceptedQty + l.damagedQty >= l.orderedQty
  );
  const nextPoStatus = allFulfilled ? 'Received' : 'Partially Received';

  const updatedPo: PurchaseOrder = {
    ...po,
    lines: updatedPoLines,
    status: nextPoStatus,
  };

  const nextActivities = appendActivity(
    state.activities,
    'Stock received',
    `${grnNumber} recorded ${totalAcceptedNow} accepted units against ${po.poNumber} and synced to Stock Inward.`,
    'Purchases',
    userName
  );

  const updatedNotifications = allFulfilled
    ? state.notifications.map((n) =>
        n.targetRoute === 'grn' && n.relatedPoId === po.id
          ? { ...n, read: true, bannerDismissed: true }
          : n
      )
    : state.notifications;

  return {
    ok: true,
    state: {
      ...state,
      grns: [grn, ...state.grns],
      inwards: [...newInwards, ...state.inwards],
      purchaseOrders: state.purchaseOrders.map((p) => (p.id === po.id ? updatedPo : p)),
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      notifications: updatedNotifications,
      activities: nextActivities,
    },
    message: `${grnNumber} accepted. Stock added to warehouse and Stock Inward.`,
  };
}

export function recordPurchaseReturn(
  state: InventoryAppState,
  input: {
    supplierId: string;
    purchaseOrderId?: string;
    returnDate: string;
    notes: string;
    lines: {
      productId: string;
      warehouseId: string;
      returnedQty: number;
      unitCost: number;
      reason: string;
    }[];
  },
  userName: string
): EngineResult {
  if (!input.supplierId || input.lines.length === 0) {
    return { ok: false, state, error: 'Select a supplier and at least one return item.' };
  }
  if (input.lines.some((l) => !l.productId || !l.warehouseId || l.returnedQty <= 0)) {
    return { ok: false, state, error: 'Select a product, warehouse, and return quantity > 0.' };
  }
  for (const line of input.lines) {
    const bal = getWarehouseBalance(state, line.productId, line.warehouseId);
    if (bal.availableQty < line.returnedQty) {
      const prod = state.products.find((p) => p.id === line.productId);
      return {
        ok: false,
        state,
        error: `Insufficient available stock for ${prod?.sku ?? 'item'} (${bal.availableQty} available).`,
      };
    }
  }

  const returnNumber = generateSequenceNumber('PR', state.purchaseReturns.length);
  let nextBalances = [...state.stockBalances];
  let nextLedger = [...state.stockLedger];

  for (const line of input.lines) {
    const prod = state.products.find((p) => p.id === line.productId);
    if (prod && prod.trackInventory) {
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({ ...b, physicalQty: Math.max(0, b.physicalQty - line.returnedQty) })
      );
      nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
        date: input.returnDate,
        product: prod,
        transactionType: 'PURCHASE_RETURN',
        referenceNumber: returnNumber,
        warehouseId: line.warehouseId,
        qtyIn: 0,
        qtyOut: line.returnedQty,
        unitCost: line.unitCost,
        responsibleUser: userName,
        notes: line.reason,
      });
    }
  }

  const pr: PurchaseReturn = {
    id: generateId('PR'),
    returnNumber,
    supplierId: input.supplierId,
    purchaseOrderId: input.purchaseOrderId,
    returnDate: input.returnDate,
    lines: input.lines,
    notes: input.notes,
    createdBy: userName,
    createdAt: new Date().toISOString(),
  };

  const nextActivities = appendActivity(
    state.activities,
    'Purchase return processed',
    `${returnNumber} returned stock to supplier.`,
    'Purchases',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      purchaseReturns: [pr, ...state.purchaseReturns],
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      activities: nextActivities,
    },
    message: `Purchase Return ${returnNumber} recorded.`,
  };
}

function makeSoHistoryEvent(
  eventType: SalesOrderHistoryEvent['eventType'],
  newStatus: SalesOrderStatus,
  summary: string,
  performedBy: string,
  previousStatus?: SalesOrderStatus,
  details?: string
): SalesOrderHistoryEvent {
  return {
    id: generateId('SOH'),
    timestamp: new Date().toISOString(),
    eventType,
    previousStatus,
    newStatus,
    summary,
    details,
    performedBy,
  };
}

export interface AvailabilityLineCheckInput {
  productId: string;
  warehouseId: string;
  quantity: number;
}

export interface AvailabilityAlternativeWarehouse {
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
}

export interface AvailabilityLineResult {
  index: number;
  productId: string;
  productName: string;
  sku: string;
  warehouseId: string;
  warehouseName: string;
  requestedQty: number;
  cumulativeRequestedInWh: number;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  trackInventory: boolean;
  sufficient: boolean;
  shortageQty: number;
  alternatives: AvailabilityAlternativeWarehouse[];
}

export interface AvailabilityCheckReport {
  ok: boolean;
  error?: string;
  allSufficient: boolean;
  results: AvailabilityLineResult[];
}

export function checkSalesOrderAvailability(
  state: InventoryAppState,
  lines: AvailabilityLineCheckInput[]
): AvailabilityCheckReport {
  if (!lines || lines.length === 0) {
    return {
      ok: false,
      error: 'Add at least one product line before checking availability.',
      allSufficient: false,
      results: [],
    };
  }

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.productId || !l.warehouseId || !Number.isFinite(l.quantity) || l.quantity <= 0) {
      return {
        ok: false,
        error: `Line ${i + 1}: select a valid product, warehouse, and quantity > 0.`,
        allSufficient: false,
        results: [],
      };
    }
  }

  // Track cumulative requested qty per (productId, warehouseId) to prevent overselling across split lines
  const cumulativeByKey = new Map<string, number>();
  for (const l of lines) {
    const key = `${l.productId}::${l.warehouseId}`;
    cumulativeByKey.set(key, (cumulativeByKey.get(key) ?? 0) + l.quantity);
  }

  const results: AvailabilityLineResult[] = lines.map((l, index) => {
    const prod = state.products.find((p) => p.id === l.productId);
    const wh = state.warehouses.find((w) => w.id === l.warehouseId);
    const key = `${l.productId}::${l.warehouseId}`;
    const cumulativeRequestedInWh = cumulativeByKey.get(key) ?? l.quantity;

    if (!prod || !prod.trackInventory) {
      return {
        index,
        productId: l.productId,
        productName: prod?.name ?? 'Unknown Product',
        sku: prod?.sku ?? '',
        warehouseId: l.warehouseId,
        warehouseName: wh?.name ?? 'Warehouse',
        requestedQty: l.quantity,
        cumulativeRequestedInWh,
        physicalQty: 0,
        reservedQty: 0,
        availableQty: 0,
        trackInventory: false,
        sufficient: true,
        shortageQty: 0,
        alternatives: [],
      };
    }

    const bal = getWarehouseBalance(state, l.productId, l.warehouseId);
    const sufficient = bal.availableQty >= cumulativeRequestedInWh;
    const shortageQty = Math.max(0, cumulativeRequestedInWh - bal.availableQty);

    const alternatives: AvailabilityAlternativeWarehouse[] = !sufficient
      ? state.warehouses
          .filter((w) => w.status === 'Active' && w.id !== l.warehouseId)
          .map((w) => {
            const altBal = getWarehouseBalance(state, l.productId, w.id);
            return {
              warehouseId: w.id,
              warehouseName: w.name,
              warehouseCode: w.code,
              physicalQty: altBal.physicalQty,
              reservedQty: altBal.reservedQty,
              availableQty: altBal.availableQty,
            };
          })
          .filter((a) => a.availableQty > 0)
          .sort((a, b) => b.availableQty - a.availableQty)
      : [];

    return {
      index,
      productId: l.productId,
      productName: prod.name,
      sku: prod.sku,
      warehouseId: l.warehouseId,
      warehouseName: wh?.name ?? 'Warehouse',
      requestedQty: l.quantity,
      cumulativeRequestedInWh,
      physicalQty: bal.physicalQty,
      reservedQty: bal.reservedQty,
      availableQty: bal.availableQty,
      trackInventory: true,
      sufficient,
      shortageQty,
      alternatives,
    };
  });

  return {
    ok: true,
    allSufficient: results.every((r) => r.sufficient),
    results,
  };
}

export interface SalesOrderDraftInput {
  customerId: string;
  warehouseId?: string;
  customerReference?: string;
  paymentTerms?: string;
  priceListId?: string;
  priceListName?: string;
  orderDate: string;
  expectedShipmentDate: string;
  shippingCharges?: number;
  notes: string;
  confirmAndReserve: boolean;
  availabilityChecked?: boolean;
  idempotencyKey?: string;
  lines: {
    productId: string;
    warehouseId: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discountPercent: number;
    taxPercent: number;
  }[];
}

function computeOrderTotals(
  lines: { quantity: number; unitPrice: number; discountPercent: number; taxPercent: number }[],
  shippingCharges = 0
) {
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  for (const l of lines) {
    const gross = l.quantity * l.unitPrice;
    const disc = (gross * l.discountPercent) / 100;
    const taxable = gross - disc;
    const tax = (taxable * l.taxPercent) / 100;
    subtotal += gross;
    discountTotal += disc;
    taxTotal += tax;
  }
  const shipping = Math.max(0, Number(shippingCharges) || 0);
  return {
    subtotal,
    discountTotal,
    taxTotal,
    shippingCharges: shipping,
    grandTotal: subtotal - discountTotal + taxTotal + shipping,
  };
}

export function createSalesOrder(
  state: InventoryAppState,
  input: SalesOrderDraftInput,
  userName: string
): EngineResult {
  if (
    input.idempotencyKey &&
    (state.processedIdempotencyKeys ?? []).includes(input.idempotencyKey)
  ) {
    return {
      ok: false,
      state,
      error: 'Duplicate sales order submission prevented (idempotency check).',
    };
  }

  if (!input.customerId || input.lines.length === 0) {
    return { ok: false, state, error: 'Select a customer and add at least one product.' };
  }
  if (input.lines.some((l) => !l.productId || !l.warehouseId || l.quantity <= 0)) {
    return {
      ok: false,
      state,
      error: 'Select a product, warehouse, and quantity > 0 for every line.',
    };
  }

  let nextBalances = [...state.stockBalances];
  const nextReservations = [...(state.inventoryReservations ?? [])];

  const orderNumber = generateSequenceNumber('SO', state.salesOrders.length);
  const soId = generateId('SO');
  const now = new Date().toISOString();
  const customerName =
    state.customers.find((c) => c.id === input.customerId)?.companyName || 'Customer';
  const totalUnits = input.lines.reduce((s, l) => s + l.quantity, 0);

  if (input.confirmAndReserve) {
    const availReport = checkSalesOrderAvailability(state, input.lines);
    if (!availReport.ok) {
      return { ok: false, state, error: availReport.error || 'Invalid order lines.' };
    }
    const failing = availReport.results.find((r) => !r.sufficient);
    if (failing) {
      const altHint =
        failing.alternatives.length > 0
          ? ` Alternative: ${failing.alternatives[0].warehouseName} (${failing.alternatives[0].availableQty} available).`
          : '';
      return {
        ok: false,
        state,
        error: `Insufficient available stock for ${failing.productName} at ${failing.warehouseName} (${failing.availableQty} available, ${failing.cumulativeRequestedInWh} requested).${altHint}`,
      };
    }
  }

  const builtLines = input.lines.map((l) => {
    const prod = state.products.find((p) => p.id === l.productId);
    const lineId = generateId('SOL');
    const shouldReserve = Boolean(input.confirmAndReserve && prod?.trackInventory);
    if (shouldReserve) {
      nextBalances = upsertStockBalance(
        nextBalances,
        l.productId,
        l.warehouseId,
        (b) => ({ ...b, reservedQty: b.reservedQty + l.quantity })
      );
      nextReservations.unshift({
        id: generateId('RES'),
        salesOrderId: soId,
        salesOrderNumber: orderNumber,
        lineId,
        productId: l.productId,
        warehouseId: l.warehouseId,
        reservedQty: l.quantity,
        consumedQty: 0,
        releasedQty: 0,
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      });
    }
    return {
      id: lineId,
      productId: l.productId,
      warehouseId: l.warehouseId,
      quantity: l.quantity,
      pickedQty: 0,
      reservedQty: shouldReserve ? l.quantity : 0,
      dispatchedQty: 0,
      unit: l.unit || prod?.unit || 'pcs',
      unitPrice: l.unitPrice,
      discountPercent: l.discountPercent,
      taxPercent: l.taxPercent,
    };
  });

  const totals = computeOrderTotals(input.lines, input.shippingCharges);
  const initialStatus: SalesOrderStatus = input.confirmAndReserve ? 'Confirmed' : 'Draft';

  const history: SalesOrderHistoryEvent[] = [
    makeSoHistoryEvent(
      'Order Created',
      'Draft',
      `Sales order ${orderNumber} created for ${customerName} (${totalUnits} unit(s)).`,
      userName
    ),
  ];

  if (input.availabilityChecked || input.confirmAndReserve) {
    history.unshift(
      makeSoHistoryEvent(
        'Availability Checked',
        'Draft',
        `Warehouse stock availability verified for ${orderNumber}.`,
        userName,
        'Draft'
      )
    );
  }

  if (input.confirmAndReserve) {
    history.unshift(
      makeSoHistoryEvent(
        'Order Confirmed',
        'Confirmed',
        `Sales order ${orderNumber} confirmed for ${customerName}.`,
        userName,
        'Draft'
      )
    );
    history.unshift(
      makeSoHistoryEvent(
        'Stock Reserved',
        'Confirmed',
        `Reserved ${builtLines.reduce((s, l) => s + l.reservedQty, 0)} tracked unit(s) without reducing physical stock.`,
        userName,
        'Confirmed'
      )
    );
  }

  const primaryWarehouseId = input.warehouseId || input.lines[0]?.warehouseId;

  const so: SalesOrder = {
    id: soId,
    orderNumber,
    customerId: input.customerId,
    warehouseId: primaryWarehouseId,
    customerReference: input.customerReference?.trim() || undefined,
    paymentTerms: input.paymentTerms || undefined,
    priceListId: input.priceListId,
    priceListName: input.priceListName,
    orderDate: input.orderDate,
    expectedShipmentDate: input.expectedShipmentDate,
    status: initialStatus,
    fulfilmentStage: input.confirmAndReserve ? 'Pending Pick' : undefined,
    availabilityCheckedAt: input.availabilityChecked || input.confirmAndReserve ? now : undefined,
    availabilityCheckedBy: input.availabilityChecked || input.confirmAndReserve ? userName : undefined,
    confirmedAt: input.confirmAndReserve ? now : undefined,
    confirmedBy: input.confirmAndReserve ? userName : undefined,
    dispatches: [],
    history,
    lines: builtLines,
    notes: input.notes,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    shippingCharges: totals.shippingCharges,
    grandTotal: totals.grandTotal,
    createdBy: userName,
    createdAt: now,
    updatedAt: now,
  };

  const nextActivities = appendActivity(
    state.activities,
    input.confirmAndReserve ? 'Sales order confirmed' : 'Sales order drafted',
    `${orderNumber} created for ${customerName}${
      input.confirmAndReserve ? ' with stock reserved.' : ' (Draft — no stock reserved).'
    }`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: [so, ...state.salesOrders],
      stockBalances: nextBalances,
      inventoryReservations: nextReservations,
      activities: nextActivities,
      processedIdempotencyKeys: input.idempotencyKey
        ? [...(state.processedIdempotencyKeys ?? []), input.idempotencyKey]
        : state.processedIdempotencyKeys,
    },
    message: input.confirmAndReserve
      ? `Sales Order ${orderNumber} confirmed and stock reserved.`
      : `Sales Order ${orderNumber} saved as draft.`,
  };
}

export function updateDraftSalesOrder(
  state: InventoryAppState,
  orderId: string,
  input: SalesOrderDraftInput,
  userName: string
): EngineResult {
  const existing = state.salesOrders.find((o) => o.id === orderId);
  if (!existing) return { ok: false, state, error: 'Sales order not found.' };
  if (existing.status !== 'Draft') {
    return { ok: false, state, error: 'Only Draft sales orders can be edited.' };
  }
  if (!input.customerId || input.lines.length === 0) {
    return { ok: false, state, error: 'Select a customer and add at least one product.' };
  }
  if (input.lines.some((l) => !l.productId || !l.warehouseId || l.quantity <= 0)) {
    return {
      ok: false,
      state,
      error: 'Select a product, warehouse, and quantity > 0 for every line.',
    };
  }

  const now = new Date().toISOString();
  const totals = computeOrderTotals(input.lines, input.shippingCharges);
  const customerName =
    state.customers.find((c) => c.id === input.customerId)?.companyName || 'Customer';

  const updatedLines = input.lines.map((l) => {
    const prod = state.products.find((p) => p.id === l.productId);
    return {
      id: generateId('SOL'),
      productId: l.productId,
      warehouseId: l.warehouseId,
      quantity: l.quantity,
      pickedQty: 0,
      reservedQty: 0,
      dispatchedQty: 0,
      unit: l.unit || prod?.unit || 'pcs',
      unitPrice: l.unitPrice,
      discountPercent: l.discountPercent,
      taxPercent: l.taxPercent,
    };
  });

  const extraEvents: SalesOrderHistoryEvent[] = [
    makeSoHistoryEvent(
      'Order Edited',
      'Draft',
      `Draft order ${existing.orderNumber} updated (${updatedLines.length} line(s), ${formatMoneyNote(totals.grandTotal)}).`,
      userName,
      'Draft'
    ),
  ];

  if (input.availabilityChecked) {
    extraEvents.unshift(
      makeSoHistoryEvent(
        'Availability Checked',
        'Draft',
        `Stock availability checked while editing ${existing.orderNumber}.`,
        userName,
        'Draft'
      )
    );
  }

  const updatedOrder: SalesOrder = {
    ...existing,
    customerId: input.customerId,
    warehouseId: input.warehouseId || input.lines[0]?.warehouseId,
    customerReference: input.customerReference?.trim() || undefined,
    paymentTerms: input.paymentTerms || undefined,
    priceListId: input.priceListId,
    priceListName: input.priceListName,
    orderDate: input.orderDate,
    expectedShipmentDate: input.expectedShipmentDate,
    availabilityCheckedAt: input.availabilityChecked ? now : existing.availabilityCheckedAt,
    availabilityCheckedBy: input.availabilityChecked ? userName : existing.availabilityCheckedBy,
    lines: updatedLines,
    notes: input.notes,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    shippingCharges: totals.shippingCharges,
    grandTotal: totals.grandTotal,
    updatedAt: now,
    history: [...extraEvents, ...(existing.history ?? [])],
  };

  let nextState: InventoryAppState = {
    ...state,
    salesOrders: state.salesOrders.map((o) => (o.id === orderId ? updatedOrder : o)),
    activities: appendActivity(
      state.activities,
      'Sales order edited',
      `${existing.orderNumber} draft updated for ${customerName}.`,
      'Sales',
      userName
    ),
  };

  if (input.confirmAndReserve) {
    return reserveSalesOrder(nextState, orderId, userName, input.idempotencyKey);
  }

  return {
    ok: true,
    state: nextState,
    message: `Draft order ${existing.orderNumber} updated.`,
  };
}

function formatMoneyNote(amount: number): string {
  return `Total ${Math.round(amount * 100) / 100}`;
}

export function recordSalesOrderAvailabilityCheck(
  state: InventoryAppState,
  orderId: string,
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  const report = checkSalesOrderAvailability(state, so.lines);
  if (!report.ok) {
    return { ok: false, state, error: report.error || 'Could not check availability.' };
  }
  const now = new Date().toISOString();
  const evt = makeSoHistoryEvent(
    'Availability Checked',
    so.status,
    report.allSufficient
      ? `Availability check passed for ${so.orderNumber}.`
      : `Availability check found stock shortages for ${so.orderNumber}.`,
    userName,
    so.status
  );
  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              availabilityCheckedAt: now,
              availabilityCheckedBy: userName,
              history: [evt, ...(o.history ?? [])],
            }
          : o
      ),
    },
    message: report.allSufficient
      ? `All items in ${so.orderNumber} have sufficient available stock.`
      : `Some items in ${so.orderNumber} have insufficient stock.`,
  };
}

export function reserveSalesOrder(
  state: InventoryAppState,
  orderId: string,
  userName: string,
  idempotencyKey?: string
): EngineResult {
  if (
    idempotencyKey &&
    (state.processedIdempotencyKeys ?? []).includes(idempotencyKey)
  ) {
    return {
      ok: false,
      state,
      error: 'Duplicate confirmation request ignored (already processed).',
    };
  }

  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (so.status !== 'Draft') {
    return { ok: false, state, error: 'Only draft orders can be confirmed and reserved.' };
  }

  // Prevent duplicate reservations
  const existingActiveRes = (state.inventoryReservations ?? []).some(
    (r) => r.salesOrderId === orderId && r.status === 'Active'
  );
  if (existingActiveRes) {
    return { ok: false, state, error: 'Reservations already exist for this sales order.' };
  }

  const availReport = checkSalesOrderAvailability(state, so.lines);
  if (!availReport.ok) {
    return { ok: false, state, error: availReport.error || 'Invalid order lines.' };
  }
  const failing = availReport.results.find((r) => !r.sufficient);
  if (failing) {
    const altHint =
      failing.alternatives.length > 0
        ? ` Alternative: ${failing.alternatives[0].warehouseName} (${failing.alternatives[0].availableQty} available).`
        : '';
    return {
      ok: false,
      state,
      error: `Insufficient available stock for ${failing.productName} (${failing.sku}) at ${failing.warehouseName} (${failing.availableQty} available, ${failing.cumulativeRequestedInWh} requested).${altHint}`,
    };
  }

  const now = new Date().toISOString();
  let nextBalances = [...state.stockBalances];
  const nextReservations = [...(state.inventoryReservations ?? [])];

  const nextLines = so.lines.map((line) => {
    const prod = state.products.find((p) => p.id === line.productId);
    if (prod && prod.trackInventory) {
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({ ...b, reservedQty: b.reservedQty + line.quantity })
      );
      nextReservations.unshift({
        id: generateId('RES'),
        salesOrderId: so.id,
        salesOrderNumber: so.orderNumber,
        lineId: line.id,
        productId: line.productId,
        warehouseId: line.warehouseId,
        reservedQty: line.quantity,
        consumedQty: 0,
        releasedQty: 0,
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      });
      return { ...line, reservedQty: line.quantity };
    }
    return line;
  });

  const reservedTotal = nextLines.reduce((s, l) => s + l.reservedQty, 0);
  const availEvt = makeSoHistoryEvent(
    'Availability Checked',
    'Draft',
    `Warehouse stock availability rechecked for ${so.orderNumber}.`,
    userName,
    'Draft'
  );
  const confirmEvt = makeSoHistoryEvent(
    'Order Confirmed',
    'Confirmed',
    `${so.orderNumber} confirmed.`,
    userName,
    'Draft'
  );
  const reserveEvt = makeSoHistoryEvent(
    'Stock Reserved',
    'Confirmed',
    `Reserved ${reservedTotal} tracked unit(s) across warehouse inventory.`,
    userName,
    'Confirmed'
  );

  const nextActivities = appendActivity(
    state.activities,
    'Sales order confirmed',
    `${so.orderNumber} confirmed and ${reservedTotal} unit(s) reserved.`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Confirmed',
              fulfilmentStage: 'Pending Pick',
              availabilityCheckedAt: now,
              availabilityCheckedBy: userName,
              confirmedAt: now,
              confirmedBy: userName,
              updatedAt: now,
              lines: nextLines,
              history: [reserveEvt, confirmEvt, availEvt, ...(o.history ?? [])],
            }
          : o
      ),
      stockBalances: nextBalances,
      inventoryReservations: nextReservations,
      activities: nextActivities,
      processedIdempotencyKeys: idempotencyKey
        ? [...(state.processedIdempotencyKeys ?? []), idempotencyKey]
        : state.processedIdempotencyKeys,
    },
    message: `${so.orderNumber} confirmed and ${reservedTotal} unit(s) reserved.`,
  };
}

export function startPickingSalesOrder(
  state: InventoryAppState,
  orderId: string,
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (
    so.status !== 'Confirmed' &&
    so.status !== 'Partially Dispatched' &&
    so.status !== 'Partially Fulfilled'
  ) {
    return {
      ok: false,
      state,
      error: 'Only Confirmed or Partially Dispatched orders can start picking.',
    };
  }

  const now = new Date().toISOString();
  const evt = makeSoHistoryEvent(
    'Picking Started',
    'Picking',
    `Warehouse picking started for ${so.orderNumber}.`,
    userName,
    so.status
  );

  const nextActivities = appendActivity(
    state.activities,
    'Sales order picking started',
    `${so.orderNumber} picking initiated.`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Picking',
              fulfilmentStage: 'Picking',
              pickingStartedAt: o.pickingStartedAt ?? now,
              pickingStartedBy: o.pickingStartedBy ?? userName,
              updatedAt: now,
              history: [evt, ...(o.history ?? [])],
            }
          : o
      ),
      activities: nextActivities,
    },
    message: `Picking started for ${so.orderNumber}.`,
  };
}

export function recordPickingSalesOrder(
  state: InventoryAppState,
  orderId: string,
  pickedQuantities: Record<string, number>,
  completePicking: boolean,
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (
    so.status !== 'Confirmed' &&
    so.status !== 'Picking' &&
    so.status !== 'Partially Dispatched' &&
    so.status !== 'Partially Fulfilled'
  ) {
    return {
      ok: false,
      state,
      error: 'Order must be Confirmed, Picking, or Partially Dispatched to record picked quantities.',
    };
  }

  for (const line of so.lines) {
    const outstanding = Math.max(0, line.quantity - line.dispatchedQty);
    const val = pickedQuantities[line.id] ?? line.pickedQty ?? 0;
    if (!Number.isFinite(val) || val < 0) {
      return { ok: false, state, error: 'Picked quantity cannot be negative.' };
    }
    if (val > outstanding) {
      const prod = state.products.find((p) => p.id === line.productId);
      return {
        ok: false,
        state,
        error: `Picked quantity for ${prod?.name ?? 'item'} (${val}) cannot exceed outstanding order quantity (${outstanding}).`,
      };
    }
  }

  const nextLines = so.lines.map((line) => {
    const outstanding = Math.max(0, line.quantity - line.dispatchedQty);
    const nextPicked =
      pickedQuantities[line.id] !== undefined
        ? Math.max(0, Math.min(outstanding, pickedQuantities[line.id]))
        : line.pickedQty ?? 0;
    return {
      ...line,
      pickedQty: nextPicked,
    };
  });

  const totalPicked = nextLines.reduce((s, l) => s + (l.pickedQty ?? 0), 0);
  const totalOutstanding = nextLines.reduce(
    (s, l) => s + Math.max(0, l.quantity - l.dispatchedQty),
    0
  );

  if (completePicking && totalPicked === 0) {
    return {
      ok: false,
      state,
      error: 'Enter picked quantity > 0 for at least one item before completing picking.',
    };
  }

  const now = new Date().toISOString();
  const extraEvents: SalesOrderHistoryEvent[] = [];
  if (so.status !== 'Picking') {
    extraEvents.push(
      makeSoHistoryEvent(
        'Picking Started',
        'Picking',
        `Warehouse picking started for ${so.orderNumber}.`,
        userName,
        so.status
      )
    );
  }
  if (completePicking) {
    extraEvents.unshift(
      makeSoHistoryEvent(
        'Picking Completed',
        'Picking',
        `Picked ${totalPicked}/${totalOutstanding} outstanding unit(s) for ${so.orderNumber}.`,
        userName,
        'Picking'
      )
    );
  }

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Picking',
              fulfilmentStage: completePicking ? 'Picked' : 'Picking',
              pickingStartedAt: o.pickingStartedAt ?? now,
              pickingStartedBy: o.pickingStartedBy ?? userName,
              pickedAt: completePicking ? now : o.pickedAt,
              pickedBy: completePicking ? userName : o.pickedBy,
              updatedAt: now,
              lines: nextLines,
              history: [...extraEvents, ...(o.history ?? [])],
            }
          : o
      ),
      activities: appendActivity(
        state.activities,
        completePicking ? 'Sales order picking completed' : 'Sales order picking updated',
        `${so.orderNumber}: ${totalPicked}/${totalOutstanding} unit(s) picked.`,
        'Sales',
        userName
      ),
    },
    message: completePicking
      ? `Picking completed for ${so.orderNumber} (${totalPicked} unit(s)).`
      : `Saved pick progress for ${so.orderNumber}.`,
  };
}

export function pickSalesOrder(
  state: InventoryAppState,
  orderId: string,
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  const fullPick: Record<string, number> = {};
  for (const l of so.lines) {
    fullPick[l.id] = Math.max(0, l.quantity - l.dispatchedQty);
  }
  return recordPickingSalesOrder(state, orderId, fullPick, true, userName);
}

export function packSalesOrder(
  state: InventoryAppState,
  orderId: string,
  details: {
    packageCount?: number;
    carrierName?: string;
    trackingNumber?: string;
    remarks?: string;
  },
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (
    so.status !== 'Confirmed' &&
    so.status !== 'Picking' &&
    so.status !== 'Packed' &&
    so.status !== 'Partially Dispatched' &&
    so.status !== 'Partially Fulfilled'
  ) {
    return {
      ok: false,
      state,
      error: 'Order must be Confirmed, Picking, or Partially Dispatched to pack.',
    };
  }

  const totalPicked = so.lines.reduce((s, l) => s + (l.pickedQty ?? 0), 0);
  const nextLines =
    totalPicked > 0
      ? so.lines
      : so.lines.map((l) => ({
          ...l,
          pickedQty: Math.max(0, l.quantity - l.dispatchedQty),
        }));

  const now = new Date().toISOString();
  const pkgCount = Math.max(1, Number(details.packageCount) || 1);
  const carrier = details.carrierName?.trim() || undefined;
  const tracking = details.trackingNumber?.trim() || undefined;
  const remarks = details.remarks?.trim() || undefined;
  const detailText = [
    `${pkgCount} package(s)`,
    carrier ? `Carrier: ${carrier}` : null,
    tracking ? `Tracking: ${tracking}` : null,
    remarks ? `Remarks: ${remarks}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const evt = makeSoHistoryEvent(
    'Packing Completed',
    'Packed',
    `${so.orderNumber} packed and verified for dispatch.`,
    userName,
    so.status,
    detailText
  );

  const nextActivities = appendActivity(
    state.activities,
    'Sales order packed',
    `${so.orderNumber} packed (${detailText}).`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Packed',
              fulfilmentStage: 'Packed',
              pickingStartedAt: o.pickingStartedAt ?? now,
              pickingStartedBy: o.pickingStartedBy ?? userName,
              pickedAt: o.pickedAt ?? now,
              pickedBy: o.pickedBy ?? userName,
              packedAt: now,
              packedBy: userName,
              packageCount: pkgCount,
              carrierName: carrier ?? o.carrierName,
              trackingNumber: tracking ?? o.trackingNumber,
              packingRemarks: remarks,
              updatedAt: now,
              lines: nextLines,
              history: [evt, ...(o.history ?? [])],
            }
          : o
      ),
      activities: nextActivities,
    },
    message: `${so.orderNumber} marked as Packed and ready for dispatch.`,
  };
}

export interface DispatchSalesOrderInput {
  dispatchQuantities: Record<string, number>;
  dispatchDate?: string;
  warehouseId?: string;
  courierName?: string;
  trackingNumber?: string;
  remarks?: string;
  idempotencyKey?: string;
}

export function dispatchSalesOrder(
  state: InventoryAppState,
  orderId: string,
  dispatchInput: DispatchSalesOrderInput | Record<string, number>,
  userName: string
): EngineResult {
  const normalized: DispatchSalesOrderInput =
    'dispatchQuantities' in dispatchInput &&
    typeof dispatchInput.dispatchQuantities === 'object'
      ? (dispatchInput as DispatchSalesOrderInput)
      : { dispatchQuantities: dispatchInput as Record<string, number> };

  if (
    normalized.idempotencyKey &&
    (state.processedIdempotencyKeys ?? []).includes(normalized.idempotencyKey)
  ) {
    return {
      ok: false,
      state,
      error: 'Duplicate dispatch transaction prevented (idempotency check).',
    };
  }

  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (
    so.status !== 'Confirmed' &&
    so.status !== 'Picking' &&
    so.status !== 'Packed' &&
    so.status !== 'Partially Dispatched' &&
    so.status !== 'Partially Fulfilled'
  ) {
    return {
      ok: false,
      state,
      error: 'Sales order must be Confirmed, Picking, Packed, or Partially Dispatched to dispatch.',
    };
  }

  const dispatchDate = normalized.dispatchDate || todayIsoDate();
  const courierName = normalized.courierName?.trim() || so.carrierName || '';
  const trackingNumber = normalized.trackingNumber?.trim() || so.trackingNumber || '';
  const remarks = normalized.remarks?.trim() || '';

  // Step 1: Validate all requested dispatch quantities atomically before mutating anything
  let requestedTotal = 0;
  for (const line of so.lines) {
    const remainingOrderQty = Math.max(0, line.quantity - line.dispatchedQty);
    if (remainingOrderQty === 0) continue;
    const reqDispatch =
      normalized.dispatchQuantities[line.id] !== undefined
        ? Number(normalized.dispatchQuantities[line.id])
        : remainingOrderQty;

    if (!Number.isFinite(reqDispatch) || reqDispatch < 0) {
      return { ok: false, state, error: 'Dispatch quantity cannot be negative.' };
    }
    if (reqDispatch === 0) continue;
    if (reqDispatch > remainingOrderQty) {
      return {
        ok: false,
        state,
        error: `Dispatch quantity (${reqDispatch}) exceeds remaining order quantity (${remainingOrderQty}).`,
      };
    }

    const prod = state.products.find((p) => p.id === line.productId);
    if (prod && prod.trackInventory) {
      if (reqDispatch > line.reservedQty) {
        return {
          ok: false,
          state,
          error: `Cannot dispatch ${reqDispatch} unit(s) of ${prod.name}: exceeds remaining reserved quantity (${line.reservedQty}).`,
        };
      }
      const bal = getWarehouseBalance(state, line.productId, line.warehouseId);
      if (bal.physicalQty < reqDispatch) {
        return {
          ok: false,
          state,
          error: `Insufficient physical stock for ${prod.name} (${bal.physicalQty} on hand, ${reqDispatch} requested).`,
        };
      }
    }
    requestedTotal += reqDispatch;
  }

  if (requestedTotal === 0) {
    return {
      ok: false,
      state,
      error: 'Enter dispatch quantity > 0 for at least one line.',
    };
  }

  // Step 2: Apply atomic stock, reservation, outward, ledger, and order updates
  const existingDispatchesCount =
    (state.salesDispatches ?? []).length ||
    state.salesOrders.reduce((sum, o) => sum + (o.dispatches?.length ?? 0), 0);
  const dispatchNumber = generateSequenceNumber('DSP', existingDispatchesCount);
  const now = new Date().toISOString();

  let nextBalances = [...state.stockBalances];
  let nextLedger = [...state.stockLedger];
  const nextOutwards = [...state.outwards];
  const nextReservations = [...(state.inventoryReservations ?? [])];
  const dispatchLines: {
    lineId: string;
    productId: string;
    warehouseId: string;
    dispatchedQty: number;
  }[] = [];

  const nextLines = so.lines.map((line) => {
    const remaining = Math.max(0, line.quantity - line.dispatchedQty);
    if (remaining === 0) return line;
    const reqDispatch =
      normalized.dispatchQuantities[line.id] !== undefined
        ? Number(normalized.dispatchQuantities[line.id])
        : remaining;

    if (reqDispatch <= 0) return line;

    const prod = state.products.find((p) => p.id === line.productId);
    if (prod && prod.trackInventory) {
      const releaseFromReserved = Math.min(line.reservedQty, reqDispatch);
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({
          ...b,
          physicalQty: Math.max(0, b.physicalQty - reqDispatch),
          reservedQty: Math.max(0, b.reservedQty - releaseFromReserved),
        })
      );

      // Update reservation record
      for (let i = 0; i < nextReservations.length; i++) {
        const res = nextReservations[i];
        if (
          res.salesOrderId === so.id &&
          res.lineId === line.id &&
          (res.status === 'Active' || res.status === 'Partially Consumed')
        ) {
          const nextConsumed = res.consumedQty + releaseFromReserved;
          const fullyConsumed = nextConsumed + res.releasedQty >= res.reservedQty;
          nextReservations[i] = {
            ...res,
            consumedQty: nextConsumed,
            status: fullyConsumed ? 'Consumed' : 'Partially Consumed',
            updatedAt: now,
          };
        }
      }

      // Create Stock Outward record
      const outwardNumber = generateSequenceNumber('OUT', nextOutwards.length);
      nextOutwards.unshift({
        id: generateId('OUT'),
        outwardNumber,
        productId: prod.id,
        warehouseId: line.warehouseId,
        quantity: reqDispatch,
        reason: 'Sales Order Dispatch',
        referenceDocument: `${dispatchNumber} (${so.orderNumber})`,
        outwardDate: dispatchDate,
        remarks:
          [
            courierName ? `Courier: ${courierName}` : null,
            trackingNumber ? `Tracking: ${trackingNumber}` : null,
            remarks || null,
          ]
            .filter(Boolean)
            .join(' · ') || `Dispatched for ${so.orderNumber}`,
        recordedBy: userName,
        createdAt: now,
      });

      // Create Stock Ledger entry
      nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
        date: dispatchDate,
        product: prod,
        transactionType: 'SALES_DISPATCH',
        referenceNumber: so.orderNumber,
        warehouseId: line.warehouseId,
        qtyIn: 0,
        qtyOut: reqDispatch,
        unitCost: prod.costPrice,
        responsibleUser: userName,
        notes: `${dispatchNumber}${courierName ? ` · ${courierName}` : ''}`,
      });
    }

    dispatchLines.push({
      lineId: line.id,
      productId: line.productId,
      warehouseId: line.warehouseId,
      dispatchedQty: reqDispatch,
    });

    const newDispatchedQty = line.dispatchedQty + reqDispatch;
    const newRemaining = Math.max(0, line.quantity - newDispatchedQty);
    return {
      ...line,
      dispatchedQty: newDispatchedQty,
      reservedQty: Math.max(0, line.reservedQty - reqDispatch),
      pickedQty: Math.min(line.pickedQty ?? 0, newRemaining),
    };
  });

  const dispatchRecord: SalesDispatchRecord = {
    id: generateId('DSP'),
    dispatchNumber,
    salesOrderId: so.id,
    salesOrderNumber: so.orderNumber,
    warehouseId: normalized.warehouseId || dispatchLines[0]?.warehouseId || so.warehouseId || '',
    dispatchDate,
    courierName,
    trackingNumber,
    remarks,
    lines: dispatchLines,
    dispatchedBy: userName,
    createdAt: now,
    idempotencyKey: normalized.idempotencyKey,
  };

  const allDispatched = nextLines.every((l) => l.dispatchedQty >= l.quantity);
  const nextStatus: SalesOrderStatus = allDispatched ? 'Dispatched' : 'Partially Dispatched';
  const nextStage = allDispatched ? 'Dispatched' : 'Partially Dispatched';
  const dispatchDetail = [
    `Dispatch #${dispatchNumber}`,
    `${requestedTotal} unit(s)`,
    courierName ? `Courier: ${courierName}` : null,
    trackingNumber ? `Tracking: ${trackingNumber}` : null,
    remarks ? `Remarks: ${remarks}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const evt = makeSoHistoryEvent(
    allDispatched ? 'Dispatched' : 'Partially Dispatched',
    nextStatus,
    `${dispatchNumber} dispatched ${requestedTotal} unit(s) (${nextStatus}).`,
    userName,
    so.status,
    dispatchDetail
  );

  const nextActivities = appendActivity(
    state.activities,
    allDispatched ? 'Sales order dispatched' : 'Sales order partially dispatched',
    `${so.orderNumber} (${dispatchNumber}) dispatched ${requestedTotal} unit(s).`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              fulfilmentStage: nextStage,
              carrierName: courierName || o.carrierName,
              trackingNumber: trackingNumber || o.trackingNumber,
              dispatchedAt: now,
              updatedAt: now,
              lines: nextLines,
              dispatches: [dispatchRecord, ...(o.dispatches ?? [])],
              history: [evt, ...(o.history ?? [])],
            }
          : o
      ),
      salesDispatches: [dispatchRecord, ...(state.salesDispatches ?? [])],
      stockBalances: nextBalances,
      inventoryReservations: nextReservations,
      outwards: nextOutwards,
      stockLedger: nextLedger,
      activities: nextActivities,
      processedIdempotencyKeys: normalized.idempotencyKey
        ? [...(state.processedIdempotencyKeys ?? []), normalized.idempotencyKey]
        : state.processedIdempotencyKeys,
    },
    message: `${dispatchNumber} dispatched ${requestedTotal} unit(s). Order status: ${nextStatus}.`,
  };
}

export function deliverSalesOrder(
  state: InventoryAppState,
  orderId: string,
  userName: string,
  remarks?: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (so.status !== 'Dispatched' && so.status !== 'Fulfilled') {
    return { ok: false, state, error: 'Only Dispatched orders can be marked as Delivered.' };
  }

  const now = new Date().toISOString();
  const cleanRemarks = remarks?.trim() || undefined;
  const evt = makeSoHistoryEvent(
    'Delivered',
    'Delivered',
    `${so.orderNumber} marked as Delivered to customer.`,
    userName,
    so.status,
    cleanRemarks
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Delivered',
              fulfilmentStage: 'Delivered',
              deliveredAt: now,
              deliveredBy: userName,
              updatedAt: now,
              history: [evt, ...(o.history ?? [])],
            }
          : o
      ),
      activities: appendActivity(
        state.activities,
        'Sales order delivered',
        `${so.orderNumber} delivered to customer.`,
        'Sales',
        userName
      ),
    },
    message: `${so.orderNumber} marked as Delivered.`,
  };
}

export function cancelSalesOrder(
  state: InventoryAppState,
  orderId: string,
  userName: string,
  reason?: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === orderId);
  if (!so) return { ok: false, state, error: 'Sales order not found.' };
  if (
    so.status === 'Fulfilled' ||
    so.status === 'Dispatched' ||
    so.status === 'Delivered' ||
    so.status === 'Cancelled'
  ) {
    return {
      ok: false,
      state,
      error: 'Dispatched, Delivered, or already Cancelled orders cannot be cancelled.',
    };
  }

  const now = new Date().toISOString();
  let releasedUnits = 0;
  let nextBalances = [...state.stockBalances];
  const nextReservations = [...(state.inventoryReservations ?? [])];

  // Preserves dispatchedQty on partially dispatched orders; only releases remaining reservedQty!
  const nextLines = so.lines.map((line) => {
    if (line.reservedQty > 0) {
      releasedUnits += line.reservedQty;
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({
          ...b,
          reservedQty: Math.max(0, b.reservedQty - line.reservedQty),
        })
      );
      for (let i = 0; i < nextReservations.length; i++) {
        const res = nextReservations[i];
        if (
          res.salesOrderId === so.id &&
          res.lineId === line.id &&
          (res.status === 'Active' || res.status === 'Partially Consumed')
        ) {
          nextReservations[i] = {
            ...res,
            releasedQty: res.releasedQty + line.reservedQty,
            status: 'Released',
            updatedAt: now,
          };
        }
      }
    }
    return { ...line, reservedQty: 0 };
  });

  const cleanReason = reason?.trim() || undefined;
  const dispatchedKept = nextLines.reduce((s, l) => s + l.dispatchedQty, 0);
  const cancelEvt = makeSoHistoryEvent(
    'Order Cancelled',
    'Cancelled',
    `${so.orderNumber} cancelled${dispatchedKept > 0 ? ` (${dispatchedKept} already-dispatched unit(s) preserved)` : ''}.`,
    userName,
    so.status,
    cleanReason ? `Reason: ${cleanReason}` : undefined
  );

  const newEvents: SalesOrderHistoryEvent[] = [cancelEvt];
  if (releasedUnits > 0) {
    newEvents.unshift(
      makeSoHistoryEvent(
        'Reservation Released',
        'Cancelled',
        `Released ${releasedUnits} reserved unit(s) back to warehouse available stock.`,
        userName,
        'Cancelled',
        cleanReason ? `Reason: ${cleanReason}` : undefined
      )
    );
  }

  const nextActivities = appendActivity(
    state.activities,
    'Sales order cancelled',
    `${so.orderNumber} cancelled${releasedUnits > 0 ? ` and ${releasedUnits} reserved unit(s) released` : ''}.`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesOrders: state.salesOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Cancelled',
              cancelledAt: now,
              cancelledBy: userName,
              cancelReason: cleanReason,
              updatedAt: now,
              lines: nextLines,
              history: [...newEvents, ...(o.history ?? [])],
            }
          : o
      ),
      stockBalances: nextBalances,
      inventoryReservations: nextReservations,
      activities: nextActivities,
    },
    message:
      releasedUnits > 0
        ? `${so.orderNumber} cancelled and ${releasedUnits} reserved unit(s) released.`
        : `${so.orderNumber} cancelled.`,
  };
}

export function recordSalesReturn(
  state: InventoryAppState,
  input: {
    salesOrderId: string;
    returnDate: string;
    notes: string;
    lines: {
      productId: string;
      warehouseId: string;
      returnedQty: number;
      condition: 'Good - Restock' | 'Damaged';
      reason: string;
    }[];
  },
  userName: string
): EngineResult {
  const so = state.salesOrders.find((o) => o.id === input.salesOrderId);
  if (!so) return { ok: false, state, error: 'Select a valid Sales Order.' };
  if (input.lines.length === 0) {
    return { ok: false, state, error: 'Select at least one returned item.' };
  }

  const returnNumber = generateSequenceNumber('SR', state.salesReturns.length);
  let nextBalances = [...state.stockBalances];
  let nextLedger = [...state.stockLedger];

  for (const line of input.lines) {
    const prod = state.products.find((p) => p.id === line.productId);
    if (!prod || !prod.trackInventory) continue;
    if (line.condition === 'Good - Restock') {
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({ ...b, physicalQty: b.physicalQty + line.returnedQty })
      );
      nextLedger = appendLedgerEntry(nextLedger, nextBalances, {
        date: input.returnDate,
        product: prod,
        transactionType: 'SALES_RETURN',
        referenceNumber: returnNumber,
        warehouseId: line.warehouseId,
        qtyIn: line.returnedQty,
        qtyOut: 0,
        unitCost: prod.costPrice,
        responsibleUser: userName,
        notes: `Restocked from ${so.orderNumber} (${line.reason})`,
      });
    } else {
      nextBalances = upsertStockBalance(
        nextBalances,
        line.productId,
        line.warehouseId,
        (b) => ({ ...b, damagedQty: b.damagedQty + line.returnedQty })
      );
    }
  }

  const sr: SalesReturn = {
    id: generateId('SR'),
    returnNumber,
    salesOrderId: so.id,
    customerId: so.customerId,
    returnDate: input.returnDate,
    status: 'Processed',
    lines: input.lines,
    notes: input.notes,
    createdBy: userName,
    createdAt: new Date().toISOString(),
  };

  const nextActivities = appendActivity(
    state.activities,
    'Sales return processed',
    `${returnNumber} processed against ${so.orderNumber}.`,
    'Sales',
    userName
  );

  return {
    ok: true,
    state: {
      ...state,
      salesReturns: [sr, ...state.salesReturns],
      stockBalances: nextBalances,
      stockLedger: nextLedger,
      activities: nextActivities,
    },
    message: `Sales Return ${returnNumber} processed.`,
  };
}
