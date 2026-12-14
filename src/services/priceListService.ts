import {
  ActivityLog,
  InventoryAppState,
  PriceList,
  PriceListItemRate,
  PriceListMethod,
  PriceListType,
  PricingScheme,
  Product,
  RecordStatus,
  RoundOffMethod,
  UserProfile,
  VolumePricingTier,
} from '../types/inventory';
import { generateId, todayIsoDate } from '../utils/formatters';

export interface PriceListResult<T = InventoryAppState> {
  ok: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export type CanonicalPriceListMethod = 'Markup' | 'Markdown' | 'Custom Item Prices';

export type EffectivePriceListStatus = 'Active' | 'Inactive' | 'Scheduled' | 'Expired';

export interface PriceListInput {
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
}

export interface CalculatedProductPrice {
  productId: string;
  productName: string;
  sku: string;
  basePrice: number;
  unitPrice: number;
  currency: string;
  appliedRule: string;
  matchedTier?: VolumePricingTier;
}

export function normalizePricingMethod(method: PriceListMethod): CanonicalPriceListMethod {
  if (method === 'Percentage Markup' || method === 'Markup') return 'Markup';
  if (method === 'Percentage Discount' || method === 'Markdown') return 'Markdown';
  return 'Custom Item Prices';
}

export function canManagePriceLists(user: UserProfile | null): boolean {
  return Boolean(user && user.role === 'Admin');
}

export function applyRoundOff(amount: number, method: RoundOffMethod): number {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  switch (method) {
    case 'Nearest Whole':
      return Math.round(safe);
    case 'Nearest 5':
      return Math.round(safe / 5) * 5;
    case 'Nearest 10':
      return Math.round(safe / 10) * 10;
    case 'Ceil Whole':
      return Math.ceil(safe);
    case 'Floor Whole':
      return Math.floor(safe);
    case 'Two Decimals':
    case 'None':
    default:
      return Math.round(safe * 100) / 100;
  }
}

export function getProductBasePrice(product: Product, type: PriceListType): number {
  return type === 'Purchase' ? product.costPrice : product.sellingPrice;
}

export function calculateUnitPrice(
  basePrice: number,
  method: PriceListMethod,
  percentageValue: number,
  roundOffMethod: RoundOffMethod,
  customPrice?: number
): number {
  const canonical = normalizePricingMethod(method);
  const safeBase = Math.max(0, Number(basePrice) || 0);
  const safePct = Math.max(0, Number(percentageValue) || 0);

  if (canonical === 'Markup') {
    const raw = safeBase + (safeBase * safePct) / 100;
    return applyRoundOff(raw, roundOffMethod);
  }
  if (canonical === 'Markdown') {
    const raw = Math.max(0, safeBase - (safeBase * safePct) / 100);
    return applyRoundOff(raw, roundOffMethod);
  }
  const rawCustom = customPrice !== undefined && Number.isFinite(customPrice) ? Math.max(0, customPrice) : safeBase;
  return applyRoundOff(rawCustom, roundOffMethod);
}

export function resolveVolumeTierPrice(
  tiers: VolumePricingTier[] | undefined,
  quantity: number,
  fallbackPrice: number,
  roundOffMethod: RoundOffMethod
): { unitPrice: number; matchedTier?: VolumePricingTier } {
  if (!tiers || tiers.length === 0) {
    return { unitPrice: applyRoundOff(fallbackPrice, roundOffMethod) };
  }
  const qty = Math.max(1, Number(quantity) || 1);
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  const matched = sorted.find(
    (t) => qty >= t.minQty && (t.maxQty === null || qty <= t.maxQty)
  );
  if (matched) {
    return {
      unitPrice: applyRoundOff(matched.unitPrice, roundOffMethod),
      matchedTier: matched,
    };
  }
  return { unitPrice: applyRoundOff(fallbackPrice, roundOffMethod) };
}

export function getPriceListValidityStatus(
  pl: Pick<PriceList, 'status' | 'validFrom' | 'validTo'>,
  asOfDate: string = todayIsoDate()
): EffectivePriceListStatus {
  if (pl.status === 'Inactive') return 'Inactive';
  if (pl.validFrom && asOfDate < pl.validFrom) return 'Scheduled';
  if (pl.validTo && asOfDate > pl.validTo) return 'Expired';
  return 'Active';
}

export function isPriceListApplicable(
  pl: Pick<PriceList, 'status' | 'validFrom' | 'validTo'>,
  asOfDate: string = todayIsoDate()
): boolean {
  return getPriceListValidityStatus(pl, asOfDate) === 'Active';
}

export function validateVolumeTiers(tiers: VolumePricingTier[]): string | null {
  if (tiers.length === 0) {
    return 'Configure at least one quantity tier for Volume Pricing.';
  }
  for (const tier of tiers) {
    if (!Number.isFinite(tier.minQty) || tier.minQty < 1) {
      return 'Minimum quantity in every volume tier must be at least 1.';
    }
    if (tier.maxQty !== null) {
      if (!Number.isFinite(tier.maxQty) || tier.maxQty < tier.minQty) {
        return `Maximum quantity (${tier.maxQty}) cannot be less than minimum quantity (${tier.minQty}).`;
      }
    }
    if (!Number.isFinite(tier.unitPrice) || tier.unitPrice < 0) {
      return 'Unit price in every volume tier must be 0 or greater.';
    }
  }

  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.maxQty === null) {
      return `Volume tier starting at ${curr.minQty}+ cannot be followed by another tier (${next.minQty}).`;
    }
    if (next.minQty <= curr.maxQty) {
      return `Overlapping quantity ranges detected: ${curr.minQty}–${curr.maxQty} overlaps with ${next.minQty}–${next.maxQty ?? 'above'}.`;
    }
  }
  return null;
}

function appendPriceListActivity(
  activities: ActivityLog[],
  action: string,
  description: string,
  userName: string
): ActivityLog[] {
  const entry: ActivityLog = {
    id: generateId('ACT'),
    action,
    description,
    module: 'Price Lists',
    user: userName,
    timestamp: new Date().toISOString(),
  };
  return [entry, ...activities].slice(0, 120);
}

function validateAndBuildPriceList(
  state: InventoryAppState,
  input: PriceListInput,
  user: UserProfile | null,
  existing?: PriceList
): { ok: true; record: PriceList } | { ok: false; error: string } {
  if (!user || !canManagePriceLists(user)) {
    return {
      ok: false,
      error: 'Only an Organization Admin is authorized to create or modify Price Lists.',
    };
  }
  if (user.organizationId !== state.organization.id) {
    return {
      ok: false,
      error: 'Organization mismatch: you cannot manage Price Lists outside your organization.',
    };
  }
  if (existing && existing.organizationId !== state.organization.id) {
    return {
      ok: false,
      error: 'Price List does not belong to the active organization.',
    };
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { ok: false, error: 'Price List Name is mandatory.' };
  }

  const duplicateName = state.priceLists.find(
    (p) =>
      p.organizationId === state.organization.id &&
      p.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
      p.id !== existing?.id
  );
  if (duplicateName) {
    return { ok: false, error: `A Price List named "${trimmedName}" already exists.` };
  }

  if (!input.currency.trim()) {
    return { ok: false, error: 'Currency is mandatory.' };
  }

  const canonicalMethod = normalizePricingMethod(input.pricingMethod);
  const pct = Number(input.percentageValue);
  if (canonicalMethod !== 'Custom Item Prices') {
    if (!Number.isFinite(pct) || pct < 0) {
      return { ok: false, error: 'Percentage must be a valid number greater than or equal to 0.' };
    }
    if (canonicalMethod === 'Markdown' && pct > 100) {
      return { ok: false, error: 'Markdown percentage cannot exceed 100%.' };
    }
    if (canonicalMethod === 'Markup' && pct > 1000) {
      return { ok: false, error: 'Markup percentage cannot exceed 1000%.' };
    }
  }

  if (!input.validFrom || !input.validTo) {
    return { ok: false, error: 'Both Valid From and Valid Until dates are required.' };
  }
  if (input.validTo < input.validFrom) {
    return { ok: false, error: 'Valid Until date must not be earlier than Valid From date.' };
  }

  const appliesToAll =
    input.pricingScheme === 'Unit Pricing' && canonicalMethod !== 'Custom Item Prices'
      ? input.appliesToAll
      : false;

  const targetProductIds = appliesToAll
    ? state.products.map((p) => p.id)
    : input.selectedProductIds;

  // Prevent duplicate product entries
  const uniqueIds = new Set<string>();
  for (const pid of targetProductIds) {
    if (uniqueIds.has(pid)) {
      return { ok: false, error: 'Duplicate product entries are not allowed in the same Price List.' };
    }
    const exists = state.products.some((p) => p.id === pid);
    if (!exists) {
      return { ok: false, error: 'Selected product does not exist in Product Catalogue.' };
    }
    uniqueIds.add(pid);
  }

  if (!appliesToAll && uniqueIds.size === 0) {
    return {
      ok: false,
      error: 'Select at least one product from Product Catalogue or apply to all catalog products.',
    };
  }

  const normalizedRates: PriceListItemRate[] = [];
  for (const pid of uniqueIds) {
    const product = state.products.find((p) => p.id === pid);
    if (!product) continue;
    const basePrice = getProductBasePrice(product, input.priceListType);
    const submitted = input.itemRates.find((r) => r.productId === pid);

    if (input.pricingScheme === 'Volume Pricing') {
      const tiers = (submitted?.volumeTiers ?? []).map((t) => ({
        id: t.id || generateId('TIER'),
        minQty: Number(t.minQty),
        maxQty: t.maxQty === null || t.maxQty === undefined ? null : Number(t.maxQty),
        unitPrice: Number(t.unitPrice),
      }));
      const tierErr = validateVolumeTiers(tiers);
      if (tierErr) {
        return { ok: false, error: `${product.name} (${product.sku}): ${tierErr}` };
      }
      const sortedTiers = [...tiers]
        .sort((a, b) => a.minQty - b.minQty)
        .map((t) => ({
          ...t,
          unitPrice: applyRoundOff(t.unitPrice, input.roundOffMethod),
        }));
      normalizedRates.push({
        id: submitted?.id || generateId('PLI'),
        productId: pid,
        basePrice,
        customPrice: sortedTiers[0]?.unitPrice ?? basePrice,
        finalPrice: sortedTiers[0]?.unitPrice ?? basePrice,
        volumeTiers: sortedTiers,
      });
    } else {
      if (canonicalMethod === 'Custom Item Prices') {
        const custom = submitted?.customPrice;
        if (custom === undefined || !Number.isFinite(custom) || custom < 0) {
          return {
            ok: false,
            error: `Enter a valid custom price (>= 0) for ${product.name} (${product.sku}).`,
          };
        }
        const finalPrice = calculateUnitPrice(
          basePrice,
          canonicalMethod,
          pct,
          input.roundOffMethod,
          custom
        );
        normalizedRates.push({
          id: submitted?.id || generateId('PLI'),
          productId: pid,
          basePrice,
          customPrice: custom,
          finalPrice,
        });
      } else {
        const finalPrice = calculateUnitPrice(basePrice, canonicalMethod, pct, input.roundOffMethod);
        normalizedRates.push({
          id: submitted?.id || generateId('PLI'),
          productId: pid,
          basePrice,
          customPrice: finalPrice,
          finalPrice,
        });
      }
    }
  }

  const now = new Date().toISOString();
  const record: PriceList = {
    id: existing ? existing.id : generateId('PL'),
    organizationId: state.organization.id,
    name: trimmedName,
    description: input.description.trim(),
    priceListType: input.priceListType,
    currency: input.currency.trim(),
    pricingMethod: canonicalMethod,
    percentageValue: canonicalMethod === 'Custom Item Prices' ? 0 : pct,
    pricingScheme: input.pricingScheme,
    roundOffMethod: input.roundOffMethod,
    validFrom: input.validFrom,
    validTo: input.validTo,
    appliesToAll,
    selectedProductIds: appliesToAll ? [] : Array.from(uniqueIds),
    itemRates: normalizedRates,
    status: input.status,
    createdBy: existing ? existing.createdBy : user.name,
    updatedBy: user.name,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };

  return { ok: true, record };
}

export const priceListService = {
  getAllPriceLists(
    state: InventoryAppState,
    organizationId: string,
    filters?: {
      search?: string;
      status?: 'All' | EffectivePriceListStatus;
      currency?: string;
      type?: 'All' | PriceListType;
    }
  ): PriceList[] {
    const asOf = todayIsoDate();
    const q = filters?.search?.trim().toLowerCase() ?? '';
    return state.priceLists.filter((pl) => {
      if (pl.organizationId !== organizationId) return false;
      if (q) {
        const hit =
          pl.name.toLowerCase().includes(q) ||
          pl.description.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (filters?.currency && filters.currency !== 'All' && pl.currency !== filters.currency) {
        return false;
      }
      if (filters?.type && filters.type !== 'All' && pl.priceListType !== filters.type) {
        return false;
      }
      if (filters?.status && filters.status !== 'All') {
        const effective = getPriceListValidityStatus(pl, asOf);
        if (effective !== filters.status) return false;
      }
      return true;
    });
  },

  getPriceListById(
    state: InventoryAppState,
    organizationId: string,
    id: string
  ): PriceList | null {
    return (
      state.priceLists.find((p) => p.id === id && p.organizationId === organizationId) ?? null
    );
  },

  createPriceList(
    state: InventoryAppState,
    input: PriceListInput,
    user: UserProfile | null
  ): PriceListResult<{ state: InventoryAppState; priceList: PriceList }> {
    const built = validateAndBuildPriceList(state, input, user);
    if (!built.ok) {
      return { ok: false, error: built.error };
    }

    const nextActivities = appendPriceListActivity(
      state.activities,
      'Price list created',
      `Created "${built.record.name}" (${built.record.pricingScheme}, ${built.record.pricingMethod}).`,
      user?.name ?? 'Admin'
    );

    const nextState: InventoryAppState = {
      ...state,
      priceLists: [built.record, ...state.priceLists],
      activities: nextActivities,
    };

    return {
      ok: true,
      data: { state: nextState, priceList: built.record },
      message: `Price list "${built.record.name}" created.`,
    };
  },

  updatePriceList(
    state: InventoryAppState,
    id: string,
    input: PriceListInput,
    user: UserProfile | null
  ): PriceListResult<{ state: InventoryAppState; priceList: PriceList }> {
    const existing = state.priceLists.find((p) => p.id === id);
    if (!existing) {
      return { ok: false, error: 'Price List not found.' };
    }
    const built = validateAndBuildPriceList(state, input, user, existing);
    if (!built.ok) {
      return { ok: false, error: built.error };
    }

    const nextActivities = appendPriceListActivity(
      state.activities,
      'Price list updated',
      `Updated "${built.record.name}" (${built.record.pricingScheme}, ${built.record.pricingMethod}).`,
      user?.name ?? 'Admin'
    );

    const nextState: InventoryAppState = {
      ...state,
      priceLists: state.priceLists.map((p) => (p.id === id ? built.record : p)),
      activities: nextActivities,
    };

    return {
      ok: true,
      data: { state: nextState, priceList: built.record },
      message: `Price list "${built.record.name}" updated.`,
    };
  },

  togglePriceListStatus(
    state: InventoryAppState,
    id: string,
    nextStatus: RecordStatus,
    user: UserProfile | null
  ): PriceListResult<{ state: InventoryAppState; priceList: PriceList }> {
    if (!user || !canManagePriceLists(user)) {
      return {
        ok: false,
        error: 'Only an Organization Admin is authorized to activate or deactivate Price Lists.',
      };
    }
    const existing = state.priceLists.find(
      (p) => p.id === id && p.organizationId === state.organization.id
    );
    if (!existing) {
      return { ok: false, error: 'Price List not found in this organization.' };
    }

    const updated: PriceList = {
      ...existing,
      status: nextStatus,
      updatedBy: user.name,
      updatedAt: new Date().toISOString(),
    };

    const nextActivities = appendPriceListActivity(
      state.activities,
      nextStatus === 'Active' ? 'Price list activated' : 'Price list deactivated',
      `${existing.name} marked as ${nextStatus}.`,
      user.name
    );

    return {
      ok: true,
      data: {
        state: {
          ...state,
          priceLists: state.priceLists.map((p) => (p.id === id ? updated : p)),
          activities: nextActivities,
        },
        priceList: updated,
      },
      message: `Price list "${existing.name}" is now ${nextStatus}.`,
    };
  },

  deletePriceList(
    state: InventoryAppState,
    id: string,
    user: UserProfile | null
  ): PriceListResult<InventoryAppState> {
    if (!user || !canManagePriceLists(user)) {
      return {
        ok: false,
        error: 'Only an Organization Admin is authorized to delete Price Lists.',
      };
    }
    const existing = state.priceLists.find(
      (p) => p.id === id && p.organizationId === state.organization.id
    );
    if (!existing) {
      return { ok: false, error: 'Price List not found in this organization.' };
    }

    const usedInSales = state.salesOrders.some((so) => so.priceListId === id);
    const usedInPurchases = state.purchaseOrders.some((po) => po.priceListId === id);
    if (usedInSales || usedInPurchases) {
      return {
        ok: false,
        error: `Cannot delete "${existing.name}" because it is referenced by existing ${
          usedInSales ? 'Sales Orders' : 'Purchase Orders'
        }. Deactivate it instead to preserve historical pricing.`,
      };
    }

    const nextActivities = appendPriceListActivity(
      state.activities,
      'Price list deleted',
      `Deleted unused price list "${existing.name}".`,
      user.name
    );

    return {
      ok: true,
      data: {
        ...state,
        priceLists: state.priceLists.filter((p) => p.id !== id),
        activities: nextActivities,
      },
      message: `Deleted price list "${existing.name}".`,
    };
  },

  fetchProductsForPriceList(
    state: InventoryAppState,
    priceListId: string,
    organizationId: string
  ): { product: Product; entry?: PriceListItemRate; basePrice: number; unitPrice: number }[] {
    const pl = this.getPriceListById(state, organizationId, priceListId);
    if (!pl) return [];
    const products = pl.appliesToAll
      ? state.products
      : state.products.filter((p) => pl.selectedProductIds.includes(p.id));

    return products.map((product) => {
      const calc = this.calculateProductPrice(state, {
        priceListId: pl.id,
        productId: product.id,
        quantity: 1,
        organizationId,
        ignoreValidity: true,
      });
      const entry = pl.itemRates.find((r) => r.productId === product.id);
      const basePrice = getProductBasePrice(product, pl.priceListType);
      return {
        product,
        entry,
        basePrice,
        unitPrice: calc.ok && calc.data ? calc.data.unitPrice : basePrice,
      };
    });
  },

  calculateProductPrice(
    state: InventoryAppState,
    params: {
      priceListId: string;
      productId: string;
      quantity?: number;
      asOfDate?: string;
      organizationId: string;
      ignoreValidity?: boolean;
    }
  ): PriceListResult<CalculatedProductPrice> {
    const pl = this.getPriceListById(state, params.organizationId, params.priceListId);
    if (!pl) {
      return { ok: false, error: 'Price List not found for this organization.' };
    }

    const product = state.products.find((p) => p.id === params.productId);
    if (!product) {
      return { ok: false, error: 'Product not found in Product Catalogue.' };
    }

    const basePrice = getProductBasePrice(product, pl.priceListType);
    const asOf = params.asOfDate || todayIsoDate();

    if (!params.ignoreValidity && !isPriceListApplicable(pl, asOf)) {
      const validityState = getPriceListValidityStatus(pl, asOf);
      return {
        ok: true,
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          basePrice,
          unitPrice: basePrice,
          currency: state.organization.defaultCurrency,
          appliedRule: `Standard price (${pl.name} is ${validityState})`,
        },
      };
    }

    const appliesToProduct =
      pl.appliesToAll || pl.selectedProductIds.includes(product.id);
    if (!appliesToProduct) {
      return {
        ok: true,
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          basePrice,
          unitPrice: basePrice,
          currency: state.organization.defaultCurrency,
          appliedRule: `Not included in ${pl.name} (standard price applied)`,
        },
      };
    }

    const entry = pl.itemRates.find((r) => r.productId === product.id);
    const canonical = normalizePricingMethod(pl.pricingMethod);
    const qty = Math.max(1, Number(params.quantity) || 1);

    if (pl.pricingScheme === 'Volume Pricing') {
      const fallback = calculateUnitPrice(
        basePrice,
        canonical,
        pl.percentageValue,
        pl.roundOffMethod,
        entry?.customPrice
      );
      const resolved = resolveVolumeTierPrice(
        entry?.volumeTiers,
        qty,
        fallback,
        pl.roundOffMethod
      );
      return {
        ok: true,
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          basePrice,
          unitPrice: resolved.unitPrice,
          currency: pl.currency,
          appliedRule: resolved.matchedTier
            ? `${pl.name} (Qty ${resolved.matchedTier.minQty}–${
                resolved.matchedTier.maxQty ?? '∞'
              })`
            : `${pl.name} (Volume fallback)`,
          matchedTier: resolved.matchedTier,
        },
      };
    }

    const unitPrice = calculateUnitPrice(
      basePrice,
      canonical,
      pl.percentageValue,
      pl.roundOffMethod,
      entry?.customPrice
    );

    return {
      ok: true,
      data: {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        basePrice,
        unitPrice,
        currency: pl.currency,
        appliedRule:
          canonical === 'Custom Item Prices'
            ? `${pl.name} (Custom Rate)`
            : `${pl.name} (${canonical} ${pl.percentageValue}%)`,
      },
    };
  },

  fetchApplicablePriceLists(
    state: InventoryAppState,
    params: {
      organizationId: string;
      type?: PriceListType;
      asOfDate?: string;
    }
  ): PriceList[] {
    const asOf = params.asOfDate || todayIsoDate();
    return state.priceLists.filter((pl) => {
      if (pl.organizationId !== params.organizationId) return false;
      if (params.type && pl.priceListType !== params.type) return false;
      return isPriceListApplicable(pl, asOf);
    });
  },
};

export function syncProductBasePricesInPriceLists(
  priceLists: PriceList[],
  product: Product
): PriceList[] {
  return priceLists.map((pl) => {
    const basePrice = getProductBasePrice(product, pl.priceListType);
    const canonical = normalizePricingMethod(pl.pricingMethod);
    const isIncluded = pl.appliesToAll || pl.selectedProductIds.includes(product.id);
    if (!isIncluded) return pl;

    const existingEntry = pl.itemRates.find((r) => r.productId === product.id);
    if (!existingEntry) {
      if (pl.pricingScheme === 'Unit Pricing' && canonical !== 'Custom Item Prices') {
        const finalPrice = calculateUnitPrice(
          basePrice,
          canonical,
          pl.percentageValue,
          pl.roundOffMethod
        );
        return {
          ...pl,
          itemRates: [
            ...pl.itemRates,
            {
              id: generateId('PLI'),
              productId: product.id,
              basePrice,
              customPrice: finalPrice,
              finalPrice,
            },
          ],
          updatedAt: new Date().toISOString(),
        };
      }
      return pl;
    }

    const updatedRates = pl.itemRates.map((r) => {
      if (r.productId !== product.id) return r;
      if (pl.pricingScheme === 'Volume Pricing') {
        return { ...r, basePrice };
      }
      if (canonical === 'Custom Item Prices') {
        return {
          ...r,
          basePrice,
          finalPrice: calculateUnitPrice(
            basePrice,
            canonical,
            pl.percentageValue,
            pl.roundOffMethod,
            r.customPrice
          ),
        };
      }
      const nextFinal = calculateUnitPrice(
        basePrice,
        canonical,
        pl.percentageValue,
        pl.roundOffMethod
      );
      return {
        ...r,
        basePrice,
        customPrice: nextFinal,
        finalPrice: nextFinal,
      };
    });

    return {
      ...pl,
      itemRates: updatedRates,
      updatedAt: new Date().toISOString(),
    };
  });
}
