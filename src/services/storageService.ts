import { createSeedData } from '../data/seedData';
import { InventoryAppState, PriceList } from '../types/inventory';
import { generateId, generateSequenceNumber } from '../utils/formatters';
import { calculateUnitPrice, getProductBasePrice, normalizePricingMethod } from './priceListService';

export const STORAGE_KEY = 'ayksa_inventory_state_v7';
const LEGACY_KEYS = [
  'ayksa_inventory_state_v1',
  'ayksa_inventory_state_v2',
  'ayksa_inventory_state_v3',
  'ayksa_inventory_state_v4',
  'ayksa_inventory_state_v5',
  'ayksa_inventory_state_v6',
];

const LEGACY_SEEDED_CATEGORY_IDS = new Set(['CAT-1', 'CAT-2', 'CAT-3', 'CAT-4', 'CAT-5', 'CAT-6']);
const LEGACY_SEEDED_BRAND_IDS = new Set(['BRD-1', 'BRD-2', 'BRD-3', 'BRD-4', 'BRD-5']);

export const storageService = {
  loadState(): InventoryAppState {
    try {
      for (const k of LEGACY_KEYS) localStorage.removeItem(k);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedData();
        this.saveState(seed);
        return seed;
      }
      const parsed = JSON.parse(raw) as InventoryAppState;
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.warehouses)) {
        const seed = createSeedData();
        this.saveState(seed);
        return seed;
      }
      const cleanedCategories = (parsed.categories || []).filter(
        (c) => !LEGACY_SEEDED_CATEGORY_IDS.has(c.id)
      );
      const cleanedBrands = (parsed.brands || []).filter(
        (b) => !LEGACY_SEEDED_BRAND_IDS.has(b.id)
      );
      const existingUsers = Array.isArray(parsed.users) ? parsed.users : [];
      const seed = createSeedData();
      let usersChanged = false;
      const syncedUsers = [...existingUsers];
      for (const defaultUser of seed.users) {
        const idx = syncedUsers.findIndex((u) => u.id === defaultUser.id);
        if (idx === -1) {
          syncedUsers.push(defaultUser);
          usersChanged = true;
        } else if (
          (defaultUser.id === 'USR-002' && syncedUsers[idx].email !== defaultUser.email) ||
          (defaultUser.id === 'USR-003' && syncedUsers[idx].email !== defaultUser.email)
        ) {
          syncedUsers[idx] = defaultUser;
          usersChanged = true;
        }
      }

      const cleanedWarehouses = (parsed.warehouses || []).filter((w) => w.id !== 'WH-DEL');
      const cleanedBalances = (parsed.stockBalances || []).filter(
        (b) => b.warehouseId !== 'WH-DEL'
      );

      // Backfill any already-accepted GRNs into Stock Inward automatically
      const syncedInwards = Array.isArray(parsed.inwards) ? [...parsed.inwards] : [];
      const existingGrns = Array.isArray(parsed.grns) ? parsed.grns : [];
      let inwardsBackfilled = false;
      for (const grn of [...existingGrns].reverse()) {
        for (const line of grn.lines || []) {
          if (line.acceptedQty <= 0) continue;
          const alreadySynced = syncedInwards.some(
            (inw) =>
              inw.productId === line.productId &&
              inw.warehouseId === line.warehouseId &&
              inw.referenceDocument.includes(grn.grnNumber)
          );
          if (!alreadySynced) {
            syncedInwards.unshift({
              id: generateId('INW'),
              inwardNumber: generateSequenceNumber('INW', syncedInwards.length),
              productId: line.productId,
              warehouseId: line.warehouseId,
              quantity: line.acceptedQty,
              unitCost: line.unitCost,
              receivedDate: grn.receivedDate,
              referenceDocument: `${grn.grnNumber} (${grn.poNumber})`,
              remarks: grn.notes?.trim() || `Auto-fetched from accepted ${grn.grnNumber}`,
              recordedBy: grn.receivedBy,
              createdAt: grn.createdAt || new Date().toISOString(),
            });
            inwardsBackfilled = true;
          }
        }
      }

      // Backfill any already-dispatched or received Stock Transfers into Stock Outward automatically
      const syncedOutwards = Array.isArray(parsed.outwards) ? [...parsed.outwards] : [];
      const existingTransfers = Array.isArray(parsed.transfers) ? parsed.transfers : [];
      let outwardsBackfilled = false;
      for (const trf of [...existingTransfers].reverse()) {
        if (
          trf.status !== 'In Transit' &&
          trf.status !== 'Partially Received' &&
          trf.status !== 'Received'
        ) {
          continue;
        }
        const srcName =
          cleanedWarehouses.find((w) => w.id === trf.sourceWarehouseId)?.name ??
          trf.sourceWarehouseId;
        const destName =
          cleanedWarehouses.find((w) => w.id === trf.destinationWarehouseId)?.name ??
          trf.destinationWarehouseId;
        for (const line of trf.lines || []) {
          if (line.dispatchedQty <= 0) continue;
          const alreadySynced = syncedOutwards.some(
            (out) =>
              out.productId === line.productId &&
              out.warehouseId === trf.sourceWarehouseId &&
              out.referenceDocument.includes(trf.transferNumber)
          );
          if (!alreadySynced) {
            syncedOutwards.unshift({
              id: generateId('OUT'),
              outwardNumber: generateSequenceNumber('OUT', syncedOutwards.length),
              productId: line.productId,
              warehouseId: trf.sourceWarehouseId,
              quantity: line.dispatchedQty,
              reason: 'Warehouse Transfer',
              referenceDocument: `${trf.transferNumber} → ${destName}`,
              outwardDate: trf.transferDate,
              remarks: trf.notes?.trim() || `Transferred from ${srcName} to ${destName}`,
              recordedBy: trf.createdBy,
              createdAt: trf.updatedAt || trf.createdAt || new Date().toISOString(),
            });
            outwardsBackfilled = true;
          }
        }
      }

      // Normalize PriceList records with new metadata & canonical pricing methods
      const orgId = parsed.organization?.id || 'ORG-AYKSA-01';
      let priceListsMigrated = false;
      const syncedPriceLists: PriceList[] = (parsed.priceLists || []).map((pl) => {
        const canonicalMethod = normalizePricingMethod(pl.pricingMethod);
        const type = pl.priceListType || 'Sales';
        const scheme = pl.pricingScheme || 'Unit Pricing';
        const roundOff = pl.roundOffMethod || 'None';
        if (
          !pl.organizationId ||
          !pl.priceListType ||
          !pl.pricingScheme ||
          !pl.roundOffMethod ||
          pl.pricingMethod !== canonicalMethod ||
          !pl.createdAt
        ) {
          priceListsMigrated = true;
        }
        const nowIso = new Date().toISOString();
        const normalizedRates = (pl.itemRates || []).map((r) => {
          const prod = parsed.products.find((p) => p.id === r.productId);
          const base = r.basePrice ?? (prod ? getProductBasePrice(prod, type) : 0);
          const finalPrice =
            r.finalPrice ??
            calculateUnitPrice(base, canonicalMethod, pl.percentageValue, roundOff, r.customPrice);
          return {
            ...r,
            id: r.id || generateId('PLI'),
            basePrice: base,
            finalPrice,
          };
        });
        return {
          ...pl,
          organizationId: pl.organizationId || orgId,
          priceListType: type,
          pricingMethod: canonicalMethod,
          pricingScheme: scheme,
          roundOffMethod: roundOff,
          itemRates: normalizedRates,
          createdBy: pl.createdBy || 'Demo User',
          updatedBy: pl.updatedBy || 'Demo User',
          createdAt: pl.createdAt || nowIso,
          updatedAt: pl.updatedAt || nowIso,
        };
      });

      if (
        cleanedCategories.length !== (parsed.categories || []).length ||
        cleanedBrands.length !== (parsed.brands || []).length ||
        cleanedWarehouses.length !== (parsed.warehouses || []).length ||
        cleanedBalances.length !== (parsed.stockBalances || []).length ||
        usersChanged ||
        inwardsBackfilled ||
        outwardsBackfilled ||
        priceListsMigrated
      ) {
        const updated: InventoryAppState = {
          ...parsed,
          categories: cleanedCategories,
          brands: cleanedBrands,
          warehouses: cleanedWarehouses,
          stockBalances: cleanedBalances,
          inwards: syncedInwards,
          outwards: syncedOutwards,
          priceLists: syncedPriceLists,
          users: syncedUsers,
        };
        this.saveState(updated);
        return updated;
      }
      return parsed;
    } catch {
      return createSeedData();
    }
  },

  saveState(state: InventoryAppState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  },

  resetDemoData(): InventoryAppState {
    const fresh = createSeedData();
    this.saveState(fresh);
    return fresh;
  },
};
