import { RouteId, UserProfile } from '../types/inventory';

const LEGACY_SESSION_KEY = 'ayksa_inventory_session_v1';
const TAB_SESSION_PREFIX = 'ayksa_inventory_tab_session_v1_';
const REMEMBER_SESSION_PREFIX = 'ayksa_inventory_session_v1_';

export type LoginPortal = 'default' | 'admin' | 'manager' | 'warehouse';

export interface AuthSession {
  user: UserProfile;
  rememberMe: boolean;
  authenticatedAt: string;
}

export interface DemoLoginAccount {
  id: string;
  portal: 'admin' | 'manager' | 'warehouse';
  label: string;
  portalTitle: string;
  badge: string;
  description: string;
  email: string;
  password: string;
  profile: UserProfile;
}

export function getActivePortal(): LoginPortal {
  if (typeof window === 'undefined') return 'default';
  const param = new URLSearchParams(window.location.search).get('portal');
  if (param === 'admin' || param === 'manager' || param === 'warehouse') {
    return param;
  }
  return 'default';
}

export function getPortalUrl(portal: 'admin' | 'manager' | 'warehouse'): string {
  if (typeof window === 'undefined') return `?portal=${portal}`;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('portal', portal);
    return url.toString();
  } catch {
    return `?portal=${portal}`;
  }
}

function getTabSessionKey(): string {
  return `${TAB_SESSION_PREFIX}${getActivePortal()}`;
}

function getRememberKey(): string {
  return `${REMEMBER_SESSION_PREFIX}${getActivePortal()}`;
}

export const DEMO_ACCOUNTS: DemoLoginAccount[] = [
  {
    id: 'admin',
    portal: 'admin',
    label: 'Demo User',
    portalTitle: 'Admin Login',
    badge: 'Admin',
    description: 'Full access across all warehouses, modules & settings',
    email: 'demo@ayksainventory.com',
    password: 'Demo@123',
    profile: {
      id: 'USR-001',
      name: 'Demo User',
      email: 'demo@ayksainventory.com',
      role: 'Admin',
      organizationId: 'ORG-AYKSA-01',
      organizationName: 'AYKSA Demo Organization',
      phone: '+91 98450 11223',
      department: 'Operations',
      status: 'Active',
      lastLoginAt: new Date().toISOString(),
    },
  },
  {
    id: 'manager',
    portal: 'manager',
    label: 'Demo Manager',
    portalTitle: 'Manager Login',
    badge: 'Manager',
    description: 'Products, stock, sales, purchases & reports across warehouses',
    email: 'manager@ayksainventory.com',
    password: 'Manager@123',
    profile: {
      id: 'USR-002',
      name: 'Demo Manager',
      email: 'manager@ayksainventory.com',
      role: 'Inventory Manager',
      organizationId: 'ORG-AYKSA-01',
      organizationName: 'AYKSA Demo Organization',
      phone: '+91 98801 44510',
      department: 'Supply Chain & Operations',
      status: 'Active',
      lastLoginAt: new Date().toISOString(),
    },
  },
  {
    id: 'wh-staff',
    portal: 'warehouse',
    label: 'Wh Staff',
    portalTitle: 'Warehouse Login',
    badge: 'Inventory Full CRUD · View Only Elsewhere',
    description: 'Full CRUD across Inventory module; read-only access across all other modules',
    email: 'whstaff@ayksainventory.com',
    password: 'Staff@123',
    profile: {
      id: 'USR-003',
      name: 'Wh Staff',
      email: 'whstaff@ayksainventory.com',
      role: 'Warehouse Staff',
      organizationId: 'ORG-AYKSA-01',
      organizationName: 'AYKSA Demo Organization',
      assignedWarehouseId: 'WH-MUM',
      assignedWarehouseName: 'Mumbai West Fulfillment',
      phone: '+91 22 4091 3320',
      department: 'Mumbai West Fulfillment',
      status: 'Active',
      lastLoginAt: new Date().toISOString(),
    },
  },
];

export const DEMO_CREDENTIALS = {
  email: DEMO_ACCOUNTS[0].email,
  password: DEMO_ACCOUNTS[0].password,
};

export type AppModule =
  | 'overview'
  | 'product-master'
  | 'inventory'
  | 'purchases'
  | 'sales'
  | 'reports'
  | 'settings'
  | 'profile';

const MANAGER_RESTRICTED_ROUTES = new Set<RouteId>([
  'settings-organization',
  'settings-users',
]);

const WAREHOUSE_STAFF_ALLOWED_ROUTES = new Set<RouteId>([
  'overview-dashboard',
  'product-catalogue',
  'product-bundles',
  'product-groups',
  'price-lists',
  'stock-overview',
  'warehouses',
  'stock-transfers',
  'stock-adjustments',
  'stock-inward',
  'stock-outward',
  'stock-ledger',
  'purchase-orders',
  'suppliers',
  'grn',
  'purchase-returns',
  'sales-orders',
  'sales-order-list',
  'sales-order-create',
  'sales-order-details',
  'sales-order-fulfilment',
  'sales-order-history',
  'customers',
  'sales-returns',
  'report-inventory-summary',
  'report-stock-movement',
  'report-low-stock',
  'report-warehouse',
  'report-purchase',
  'report-sales',
  'user-profile',
]);

export function canAccessRoute(user: UserProfile | null, route: RouteId): boolean {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  if (user.role === 'Inventory Manager') {
    return !MANAGER_RESTRICTED_ROUTES.has(route);
  }
  if (user.role === 'Warehouse Staff') {
    return WAREHOUSE_STAFF_ALLOWED_ROUTES.has(route);
  }
  return true;
}

export function canMutateModule(user: UserProfile | null, module: AppModule): boolean {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  if (user.role === 'Inventory Manager') {
    return true;
  }
  if (user.role === 'Warehouse Staff') {
    return module === 'inventory';
  }
  if (user.role === 'Sales Executive') {
    return module === 'sales' || module === 'profile';
  }
  return false;
}

export const authService = {
  signIn(
    email: string,
    password: string,
    rememberMe: boolean
  ): { success: boolean; session?: AuthSession; error?: string } {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      return { success: false, error: 'Please enter both email address and password.' };
    }

    const match = DEMO_ACCOUNTS.find(
      (acc) =>
        acc.email.toLowerCase() === normalizedEmail &&
        acc.password === password
    );

    if (match) {
      const session: AuthSession = {
        user: {
          ...match.profile,
          lastLoginAt: new Date().toISOString(),
        },
        rememberMe,
        authenticatedAt: new Date().toISOString(),
      };
      this.persistSession(session);
      return { success: true, session };
    }

    return {
      success: false,
      error:
        'Invalid credentials. Select one of the Demo Accounts below (Admin, Demo Manager, or Wh Staff).',
    };
  },

  persistSession(session: AuthSession): void {
    try {
      const serialized = JSON.stringify(session);
      sessionStorage.setItem(getTabSessionKey(), serialized);
      if (session.rememberMe) {
        localStorage.setItem(getRememberKey(), serialized);
      } else {
        localStorage.removeItem(getRememberKey());
      }
    } catch {
      // Ignore storage quota errors
    }
  },

  getSession(): AuthSession | null {
    try {
      const portal = getActivePortal();
      const tabRaw = sessionStorage.getItem(getTabSessionKey());
      const rememberRaw =
        localStorage.getItem(getRememberKey()) ||
        (portal === 'default' ? localStorage.getItem(LEGACY_SESSION_KEY) : null);
      const raw = tabRaw || rememberRaw;
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AuthSession;
      if (!parsed?.user?.email) return null;
      if (!tabRaw) {
        sessionStorage.setItem(getTabSessionKey(), raw);
      }
      return parsed;
    } catch {
      return null;
    }
  },

  updateSessionUser(partial: Partial<UserProfile>): AuthSession | null {
    const current = this.getSession();
    if (!current) return null;
    const updated: AuthSession = {
      ...current,
      user: { ...current.user, ...partial },
    };
    this.persistSession(updated);
    return updated;
  },

  signOut(): void {
    try {
      sessionStorage.removeItem(getTabSessionKey());
      localStorage.removeItem(getRememberKey());
      if (getActivePortal() === 'default') {
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
    } catch {
      // Ignore
    }
  },
};
