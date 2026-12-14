import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessRoute, canMutateModule } from '../services/authService';
import { RouteId } from '../types/inventory';

interface NavSubItem {
  id: RouteId;
  label: string;
  matchRoutes?: RouteId[];
}

interface NavGroup {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavSubItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
    items: [{ id: 'overview-dashboard', label: 'Overview Dashboard' }],
  },
  {
    key: 'product-master',
    label: 'Product Master',
    icon: Package,
    items: [
      {
        id: 'product-catalogue',
        label: 'Product Catalogue',
        matchRoutes: ['product-catalogue', 'product-form'],
      },
      { id: 'product-bundles', label: 'Product Bundles' },
      { id: 'product-groups', label: 'Product Groups' },
      { id: 'price-lists', label: 'Price Lists' },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    icon: Boxes,
    items: [
      { id: 'stock-overview', label: 'Stock Overview' },
      { id: 'warehouses', label: 'Warehouses' },
      { id: 'stock-transfers', label: 'Stock Transfers' },
      { id: 'stock-adjustments', label: 'Stock Adjustments' },
      { id: 'stock-inward', label: 'Stock Inward' },
      { id: 'stock-outward', label: 'Stock Outward' },
      { id: 'stock-ledger', label: 'Stock Ledger' },
    ],
  },
  {
    key: 'purchases',
    label: 'Purchases',
    icon: ShoppingBag,
    items: [
      { id: 'purchase-orders', label: 'Purchase Orders' },
      { id: 'suppliers', label: 'Suppliers' },
      { id: 'grn', label: 'Goods Received (GRN)' },
      { id: 'purchase-returns', label: 'Purchase Returns' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    icon: ShoppingCart,
    items: [
      {
        id: 'sales-order-list',
        label: 'Sales Order List',
        matchRoutes: ['sales-orders'],
      },
      { id: 'sales-order-create', label: 'Create Sales Order' },
      { id: 'sales-order-details', label: 'Sales Order Details' },
      { id: 'sales-order-fulfilment', label: 'Order Fulfilment' },
      { id: 'sales-order-history', label: 'Sales Order History' },
      { id: 'customers', label: 'Customers' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: BarChart3,
    items: [
      { id: 'report-inventory-summary', label: 'Inventory Summary' },
      { id: 'report-stock-movement', label: 'Stock Movement Report' },
      { id: 'report-low-stock', label: 'Low Stock Report' },
      { id: 'report-warehouse', label: 'Warehouse Report' },
      { id: 'report-purchase', label: 'Purchase Report' },
      { id: 'report-sales', label: 'Sales Report' },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: Settings,
    items: [
      { id: 'settings-organization', label: 'Organization Settings' },
      { id: 'settings-units', label: 'Units' },
      { id: 'settings-categories', label: 'Categories' },
      { id: 'settings-brands', label: 'Brands' },
      { id: 'settings-users', label: 'Users and Permissions' },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { state, user, activeRoute, navigate } = useApp();
  const scopedWarehouseId = user?.assignedWarehouseId;
  const canEditPurchases = canMutateModule(user, 'purchases');
  const pendingGrnCount = canEditPurchases
    ? state.purchaseOrders.filter((po) => {
        const receivable =
          po.status === 'Approved' || po.status === 'Partially Received';
        if (!receivable) return false;
        if (!scopedWarehouseId) return true;
        return po.lines.some((l) => l.warehouseId === scopedWarehouseId);
      }).length
    : 0;
  const pendingPoApprovalCount =
    user?.role === 'Inventory Manager'
      ? state.purchaseOrders.filter((po) => po.status === 'Pending Approval').length
      : 0;
  const unreadPoNotifCount = canEditPurchases && canAccessRoute(user, 'purchase-orders')
    ? state.notifications.filter(
        (n) => !n.read && n.targetRoute === 'purchase-orders' && !n.relatedPoId
      ).length
    : 0;
  const purchasesBadgeCount =
    pendingGrnCount + pendingPoApprovalCount + unreadPoNotifCount;
  const canEditInventory = canMutateModule(user, 'inventory');
  const incomingTransferCount = canEditInventory
    ? state.transfers.filter((trf) => {
        if (trf.status !== 'In Transit' && trf.status !== 'Partially Received') return false;
        if (scopedWarehouseId) {
          return trf.destinationWarehouseId === scopedWarehouseId;
        }
        const hasAssignedStaff = state.users.some(
          (u) => u.status === 'Active' && u.assignedWarehouseId === trf.destinationWarehouseId
        );
        return !hasAssignedStaff;
      }).length
    : 0;
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessRoute(user, item.id)),
  })).filter((group) => group.items.length > 0);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    overview: true,
    'product-master': true,
    inventory: true,
    purchases: false,
    sales: false,
    reports: false,
    settings: false,
  });

  // Preserve & auto-expand the group containing the active route
  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) =>
      g.items.some(
        (item) =>
          item.id === activeRoute ||
          (item.matchRoutes && item.matchRoutes.includes(activeRoute))
      )
    );
    if (activeGroup) {
      setExpandedGroups((prev) =>
        prev[activeGroup.key] ? prev : { ...prev, [activeGroup.key]: true }
      );
    }
  }, [activeRoute]);

  const toggleGroup = (key: string) => {
    if (collapsed) {
      onToggleCollapse();
      setExpandedGroups((prev) => ({ ...prev, [key]: true }));
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectItem = (id: RouteId) => {
    navigate(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#133A3A] text-white select-none">
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b border-white/10 shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectItem('overview-dashboard')}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-md bg-[#0F766E] flex items-center justify-center shrink-0">
            <Warehouse className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <span className="text-base font-bold tracking-tight font-display whitespace-nowrap truncate">
              AYKSA Inventory
            </span>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {collapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b border-white/10">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll py-3 px-2.5 space-y-1">
        {visibleGroups.map((group) => {
          const Icon = group.icon;
          const isExpanded = Boolean(expandedGroups[group.key]);
          const groupHasActive = group.items.some(
            (item) =>
              item.id === activeRoute ||
              (item.matchRoutes && item.matchRoutes.includes(activeRoute))
          );

          return (
            <div key={group.key} className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  if (group.items.length === 1 && collapsed) {
                    handleSelectItem(group.items[0].id);
                  } else {
                    toggleGroup(group.key);
                  }
                }}
                title={collapsed ? group.label : undefined}
                className={`w-full flex items-center ${
                  collapsed ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  groupHasActive
                    ? 'bg-white/10 text-white'
                    : 'text-slate-200 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 text-white shrink-0" />
                  {!collapsed && <span className="truncate">{group.label}</span>}
                </span>
                {!collapsed && (
                  <span className="flex items-center gap-1.5 shrink-0">
                    {group.key === 'purchases' && !isExpanded && purchasesBadgeCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#0D9488] text-white leading-none">
                        {purchasesBadgeCount}
                      </span>
                    )}
                    {group.key === 'inventory' && !isExpanded && incomingTransferCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#0D9488] text-white leading-none">
                        {incomingTransferCount}
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </span>
                )}
              </button>

              {!collapsed && isExpanded && (
                <div className="pl-7 pr-1 py-0.5 space-y-0.5">
                  {group.items.map((item) => {
                    const isActive =
                      item.id === activeRoute ||
                      Boolean(item.matchRoutes?.includes(activeRoute));
                    const poBadgeTotal =
                      unreadPoNotifCount + pendingPoApprovalCount;
                    const showPoBadge =
                      item.id === 'purchase-orders' && poBadgeTotal > 0;
                    const showGrnBadge = item.id === 'grn' && pendingGrnCount > 0;
                    const showTransferBadge =
                      item.id === 'stock-transfers' && incomingTransferCount > 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item.id)}
                        className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 rounded-md text-[13px] transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#0F766E] text-white font-medium'
                            : 'text-slate-300 hover:text-white hover:bg-white/8'
                        }`}
                      >
                        <span className="whitespace-nowrap truncate">{item.label}</span>
                        {showPoBadge && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 leading-none ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-[#0D9488] text-white'
                            }`}
                          >
                            New {poBadgeTotal}
                          </span>
                        )}
                        {showGrnBadge && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 leading-none ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-[#0D9488] text-white'
                            }`}
                          >
                            New {pendingGrnCount}
                          </span>
                        )}
                        {showTransferBadge && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 leading-none ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-[#0D9488] text-white'
                            }`}
                          >
                            New {incomingTransferCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[256px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
