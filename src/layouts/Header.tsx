import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  ChevronDown,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  AppModule,
  canAccessRoute,
  canMutateModule,
} from '../services/authService';
import { RouteId } from '../types/inventory';
import { ConfirmModal } from '../components/ui/Modal';

interface HeaderProps {
  onOpenMobileSidebar: () => void;
}

interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  route: RouteId;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileSidebar }) => {
  const {
    user,
    state,
    navigate,
    signOut,
    updateState,
    resetDemoData,
  } = useApp();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setOrgOpen(false);
        setQuickOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: SearchHit[] = [];

    for (const p of state.products) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.manufacturer?.toLowerCase().includes(q) ?? false)
      ) {
        hits.push({
          id: `p-${p.id}`,
          title: p.name,
          subtitle: `SKU: ${p.sku} · ${p.category}${p.manufacturer ? ` · ${p.manufacturer}` : ''}`,
          category: 'Product',
          route: 'product-catalogue',
        });
      }
    }
    for (const po of state.purchaseOrders) {
      if (po.poNumber.toLowerCase().includes(q)) {
        hits.push({
          id: `po-${po.id}`,
          title: po.poNumber,
          subtitle: `Status: ${po.status}`,
          category: 'Purchase Order',
          route: 'purchase-orders',
        });
      }
    }
    for (const so of state.salesOrders) {
      if (so.orderNumber.toLowerCase().includes(q)) {
        hits.push({
          id: `so-${so.id}`,
          title: so.orderNumber,
          subtitle: `Status: ${so.status}`,
          category: 'Sales Order',
          route: 'sales-orders',
        });
      }
    }
    for (const w of state.warehouses) {
      if (w.name.toLowerCase().includes(q) || w.code.toLowerCase().includes(q)) {
        hits.push({
          id: `w-${w.id}`,
          title: w.name,
          subtitle: `${w.code} · ${w.city}`,
          category: 'Warehouse',
          route: 'warehouses',
        });
      }
    }
    for (const s of state.suppliers) {
      if (s.name.toLowerCase().includes(q) || s.contactPerson.toLowerCase().includes(q)) {
        hits.push({
          id: `s-${s.id}`,
          title: s.name,
          subtitle: s.contactPerson,
          category: 'Supplier',
          route: 'suppliers',
        });
      }
    }
    for (const c of state.customers) {
      if (c.companyName.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) {
        hits.push({
          id: `c-${c.id}`,
          title: c.companyName,
          subtitle: c.name,
          category: 'Customer',
          route: 'customers',
        });
      }
    }

    return hits.filter((hit) => canAccessRoute(user, hit.route)).slice(0, 10);
  }, [query, state, user]);

  const isNotifVisible = (n: (typeof state.notifications)[number]) => {
    if (n.targetRole && user && n.targetRole !== user.role) return false;
    if (n.targetWarehouseId && user) {
      if (user.assignedWarehouseId) {
        return user.assignedWarehouseId === n.targetWarehouseId;
      }
      const hasAssignedStaff = state.users.some(
        (u) => u.status === 'Active' && u.assignedWarehouseId === n.targetWarehouseId
      );
      if (hasAssignedStaff) return false;
    }
    return true;
  };

  const visibleNotifications = useMemo(
    () => state.notifications.filter(isNotifVisible),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.notifications, state.users, user]
  );

  const unreadCount = visibleNotifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    updateState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        isNotifVisible(n) ? { ...n, read: true } : n
      ),
    }));
  };

  const closeAllDropdowns = () => {
    setOrgOpen(false);
    setQuickOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  };

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-4"
      >
        {/* Left: Mobile drawer button + Global Search */}
        <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-2 rounded-md text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div ref={searchRef} className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search products, SKUs, orders, warehouses, suppliers, customers..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#64748B]/80 focus:outline-none focus:bg-white focus:border-[#0D9488] focus:ring-2 focus:ring-[#0D9488]/15"
            />

            {searchOpen && query.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-40 overflow-hidden max-h-96 overflow-y-auto">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-[#64748B]">
                    No matching records found for &ldquo;{query}&rdquo;.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {searchResults.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => {
                          navigate(hit.route, { highlightId: hit.title });
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#F8FAFC] flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#1E293B] truncate">
                            {hit.title}
                          </p>
                          <p className="text-xs text-[#64748B] truncate">{hit.subtitle}</p>
                        </div>
                        <span className="text-[11px] font-medium text-[#0D9488] shrink-0">
                          {hit.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Org Selector, Quick Create, Notifications, Settings, Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Organization Selector */}
          <div className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                const next = !orgOpen;
                closeAllDropdowns();
                setOrgOpen(next);
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Building2 className="w-3.5 h-3.5 text-[#64748B]" />
              <span className="max-w-[170px] truncate">{state.organization.name}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
            </button>
            {orgOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E2E8F0] rounded-lg shadow-lg p-2 z-40">
                <div className="px-2.5 py-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#1E293B]">{state.organization.name}</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Currency: {state.organization.defaultCurrency} · GSTIN: {state.organization.gstin}
                  </p>
                </div>
                {canAccessRoute(user, 'settings-organization') && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate('settings-organization');
                      setOrgOpen(false);
                    }}
                    className="mt-1.5 w-full text-left px-2.5 py-2 text-xs text-[#1E293B] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
                  >
                    Manage Organization Settings
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Create (+) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !quickOpen;
                closeAllDropdowns();
                setQuickOpen(next);
              }}
              title="Quick Create"
              aria-label="Quick Create"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Quick Create</span>
            </button>
            {quickOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E2E8F0] rounded-lg shadow-lg py-1.5 z-40">
                {(
                  [
                    { label: 'New Product', route: 'product-form' as RouteId, module: 'product-master' as AppModule },
                    { label: 'New Purchase Order', route: 'purchase-orders' as RouteId, module: 'purchases' as AppModule },
                    { label: 'New Sales Order', route: 'sales-order-create' as RouteId, module: 'sales' as AppModule },
                    { label: 'New Stock Transfer', route: 'stock-transfers' as RouteId, module: 'inventory' as AppModule },
                    { label: 'Record Stock Inward', route: 'stock-inward' as RouteId, module: 'inventory' as AppModule },
                    { label: 'Record Stock Outward', route: 'stock-outward' as RouteId, module: 'inventory' as AppModule },
                    { label: 'Record Stock Adjustment', route: 'stock-adjustments' as RouteId, module: 'inventory' as AppModule },
                    { label: 'Record GRN Receipt', route: 'grn' as RouteId, module: 'purchases' as AppModule },
                  ]
                )
                  .filter(
                    (item) =>
                      canAccessRoute(user, item.route) && canMutateModule(user, item.module)
                  )
                  .map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        navigate(item.route);
                        setQuickOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !notifOpen;
                closeAllDropdowns();
                setNotifOpen(next);
              }}
              aria-label="Notifications"
              className="relative p-2 rounded-md text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E293B]">
                    Notifications ({unreadCount} unread)
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] font-medium text-[#0D9488] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {visibleNotifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                      No notifications.
                    </div>
                  ) : (
                    visibleNotifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          updateState((prev) => ({
                            ...prev,
                            notifications: prev.notifications.map((item) =>
                              item.id === n.id ? { ...item, read: true } : item
                            ),
                          }));
                          if (n.targetRoute) navigate(n.targetRoute);
                          setNotifOpen(false);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-[#F8FAFC] transition-colors cursor-pointer ${
                          n.read ? 'bg-white' : 'bg-[#0D9488]/[0.04]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1E293B]">{n.title}</span>
                          {!n.read && (
                            <span className="text-[10px] font-medium text-[#0D9488]">New</span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748B] mt-0.5 leading-snug">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Settings Shortcut */}
          {canAccessRoute(user, 'settings-organization') && (
            <button
              type="button"
              onClick={() => navigate('settings-organization')}
              title="Settings"
              aria-label="Settings"
              className="hidden sm:inline-flex p-2 rounded-md text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {/* User Profile Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !profileOpen;
                closeAllDropdowns();
                setProfileOpen(next);
              }}
              className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 rounded-full bg-[#133A3A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {user?.name?.charAt(0) ?? 'D'}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-semibold text-[#1E293B] whitespace-nowrap">
                  {user?.name ?? 'Demo User'}
                </p>
                <p className="text-[11px] text-[#64748B] whitespace-nowrap">
                  {user?.role === 'Warehouse Staff'
                    ? 'Warehouse Staff · Inventory CRUD'
                    : user?.assignedWarehouseName
                    ? `${user.role} · Mumbai West`
                    : user?.role ?? 'Admin'}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E2E8F0] rounded-lg shadow-lg py-1.5 z-40">
                <div className="px-3.5 py-2.5 border-b border-[#E2E8F0]">
                  <p className="text-sm font-semibold text-[#1E293B]">
                    {user?.name ?? 'Demo User'}
                  </p>
                  <p className="text-xs text-[#64748B] truncate">
                    {user?.organizationName ?? state.organization.name}
                  </p>
                  {user?.role === 'Warehouse Staff' ? (
                    <p className="text-[11px] font-medium text-[#0F766E] mt-1">
                      Inventory Full Module CRUD · Read Only Elsewhere
                    </p>
                  ) : (
                    user?.assignedWarehouseName && (
                      <p className="text-[11px] font-medium text-[#0F766E] mt-1">
                        Warehouse: {user.assignedWarehouseName}
                      </p>
                    )
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigate('user-profile');
                    setProfileOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#64748B]" />
                  My Profile
                </button>
                {canAccessRoute(user, 'settings-organization') && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate('settings-organization');
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                    Account Settings
                  </button>
                )}
                {user?.role === 'Admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setResetConfirmOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
                    Reset Demo Data
                  </button>
                )}
                <div className="my-1 border-t border-[#E2E8F0]" />
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    signOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetDemoData}
        title="Reset Demo Data"
        message="This will restore all products, warehouses, stock balances, orders, and ledger records to the initial AYKSA Inventory demonstration baseline. Any local edits will be cleared."
        confirmLabel="Reset Demo Data"
      />
    </>
  );
};
