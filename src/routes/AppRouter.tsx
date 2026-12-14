import React from 'react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../layouts/AppShell';
import { LoginPage } from '../pages/LoginPage';
import { OverviewPage } from '../modules/overview/OverviewPage';
import { ProductCataloguePage } from '../modules/product-master/ProductCataloguePage';
import { ProductFormPage } from '../modules/product-master/ProductFormPage';
import { ProductBundlesPage } from '../modules/product-master/ProductBundlesPage';
import { ProductGroupsPage } from '../modules/product-master/ProductGroupsPage';
import { PriceListsPage } from '../modules/product-master/PriceListsPage';
import { StockOverviewPage } from '../modules/inventory/StockOverviewPage';
import { WarehousesPage } from '../modules/inventory/WarehousesPage';
import { StockTransfersPage } from '../modules/inventory/StockTransfersPage';
import { StockAdjustmentsPage } from '../modules/inventory/StockAdjustmentsPage';
import { StockInwardPage } from '../modules/inventory/StockInwardPage';
import { StockOutwardPage } from '../modules/inventory/StockOutwardPage';
import { StockLedgerPage } from '../modules/inventory/StockLedgerPage';
import { SalesOrderListPage } from '../modules/sales/SalesOrderListPage';
import { CreateSalesOrderPage } from '../modules/sales/CreateSalesOrderPage';
import { SalesOrderDetailsPage } from '../modules/sales/SalesOrderDetailsPage';
import { OrderFulfilmentPage } from '../modules/sales/OrderFulfilmentPage';
import { SalesOrderHistoryPage } from '../modules/sales/SalesOrderHistoryPage';
import { CustomersPage } from '../modules/sales/CustomersPage';
import { SalesReturnsPage } from '../modules/sales/SalesReturnsPage';
import { PurchaseOrdersPage } from '../modules/purchases/PurchaseOrdersPage';
import { SuppliersPage } from '../modules/purchases/SuppliersPage';
import { GrnPage } from '../modules/purchases/GrnPage';
import { PurchaseReturnsPage } from '../modules/purchases/PurchaseReturnsPage';
import { ReportsPage } from '../modules/reports/ReportsPage';
import { SettingsPage } from '../modules/settings/SettingsPage';

export const AppRouter: React.FC = () => {
  const { user, activeRoute } = useApp();

  if (!user) {
    return <LoginPage />;
  }

  const renderScreen = () => {
    switch (activeRoute) {
      case 'overview-dashboard':
        return <OverviewPage />;
      case 'product-catalogue':
        return <ProductCataloguePage />;
      case 'product-form':
        return <ProductFormPage />;
      case 'product-bundles':
        return <ProductBundlesPage />;
      case 'product-groups':
        return <ProductGroupsPage />;
      case 'price-lists':
        return <PriceListsPage />;
      case 'stock-overview':
        return <StockOverviewPage />;
      case 'warehouses':
        return <WarehousesPage />;
      case 'stock-transfers':
        return <StockTransfersPage />;
      case 'stock-adjustments':
        return <StockAdjustmentsPage />;
      case 'stock-inward':
        return <StockInwardPage />;
      case 'stock-outward':
        return <StockOutwardPage />;
      case 'stock-ledger':
        return <StockLedgerPage />;
      case 'sales-orders':
      case 'sales-order-list':
        return <SalesOrderListPage />;
      case 'sales-order-create':
        return <CreateSalesOrderPage />;
      case 'sales-order-details':
        return <SalesOrderDetailsPage />;
      case 'sales-order-fulfilment':
        return <OrderFulfilmentPage />;
      case 'sales-order-history':
        return <SalesOrderHistoryPage />;
      case 'customers':
        return <CustomersPage />;
      case 'sales-returns':
        return <SalesReturnsPage />;
      case 'purchase-orders':
        return <PurchaseOrdersPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'grn':
        return <GrnPage />;
      case 'purchase-returns':
        return <PurchaseReturnsPage />;
      case 'report-inventory-summary':
      case 'report-stock-movement':
      case 'report-low-stock':
      case 'report-warehouse':
      case 'report-purchase':
      case 'report-sales':
        return <ReportsPage routeId={activeRoute} />;
      case 'settings-organization':
      case 'settings-units':
      case 'settings-categories':
      case 'settings-brands':
      case 'settings-users':
      case 'user-profile':
        return <SettingsPage routeId={activeRoute} />;
      default:
        return <OverviewPage />;
    }
  };

  return <AppShell>{renderScreen()}</AppShell>;
};
