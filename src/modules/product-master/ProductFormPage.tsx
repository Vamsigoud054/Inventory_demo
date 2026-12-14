import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  INVENTORY_ACCOUNTS,
  PURCHASE_ACCOUNTS,
  SALES_ACCOUNTS,
} from '../../data/seedData';
import { saveProduct } from '../../services/inventoryEngine';
import { ProductType, RecordStatus } from '../../types/inventory';
import { generateId } from '../../utils/formatters';
import { ProductImage } from '../../components/ui/ProductImage';
import { AppSelect } from '../../components/ui/AppSelect';

export const ProductFormPage: React.FC = () => {
  const { state, user, routeContext, navigate, updateState, setAppState, showToast } = useApp();

  const editingProduct = routeContext.editProductId
    ? state.products.find((p) => p.id === routeContext.editProductId)
    : undefined;
  const duplicatingProduct = routeContext.duplicateProductId
    ? state.products.find((p) => p.id === routeContext.duplicateProductId)
    : undefined;

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [productType, setProductType] = useState<ProductType>('Goods');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [unit, setUnit] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<RecordStatus | ''>('');

  // Section 2: Sales Information
  const [sellingPrice, setSellingPrice] = useState<string>('');
  const [salesCurrency, setSalesCurrency] = useState<string>(state.organization.defaultCurrency || 'INR');
  const [salesAccount, setSalesAccount] = useState<string>(SALES_ACCOUNTS[0].name);
  const [salesDescription, setSalesDescription] = useState('');

  // Section 3: Purchase Information
  const [costPrice, setCostPrice] = useState<string>('');
  const [purchaseCurrency, setPurchaseCurrency] = useState<string>(
    state.organization.defaultCurrency || 'INR'
  );
  const [purchaseAccount, setPurchaseAccount] = useState<string>(PURCHASE_ACCOUNTS[0].name);
  const [purchaseDescription, setPurchaseDescription] = useState('');
  const [preferredVendorId, setPreferredVendorId] = useState<string>('');

  // Section 4: Inventory Tracking
  const [trackInventory, setTrackInventory] = useState<boolean>(true);
  const [inventoryAccount, setInventoryAccount] = useState<string>(INVENTORY_ACCOUNTS[0].name);
  const [reorderPoint, setReorderPoint] = useState<string>('20');

  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setName('');
    setSku('');
    setBarcode('');
    setProductType('Goods');
    setCategory('');
    setBrand('');
    setAddingCategory(false);
    setNewCategoryName('');
    setAddingBrand(false);
    setNewBrandName('');
    setManufacturer('');
    setUnit('');
    setDescription('');
    setImageUrl('');
    setStatus('');
    setSellingPrice('');
    setSalesCurrency(state.organization.defaultCurrency || 'INR');
    setSalesAccount(SALES_ACCOUNTS[0].name);
    setSalesDescription('');
    setCostPrice('');
    setPurchaseCurrency(state.organization.defaultCurrency || 'INR');
    setPurchaseAccount(PURCHASE_ACCOUNTS[0].name);
    setPurchaseDescription('');
    setPreferredVendorId('');
    setTrackInventory(true);
    setInventoryAccount(INVENTORY_ACCOUNTS[0].name);
    setReorderPoint('20');
    setFormError('');
  };

  const handleAddNewCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      showToast('Enter a category name.', 'error');
      return;
    }
    const existing = state.categories.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setCategory(existing.name);
      setAddingCategory(false);
      setNewCategoryName('');
      showToast(`Selected existing category "${existing.name}".`, 'info');
      return;
    }
    updateState((prev) => ({
      ...prev,
      categories: [
        ...prev.categories,
        { id: generateId('CAT'), name: trimmed, status: 'Active' },
      ],
    }));
    setCategory(trimmed);
    setAddingCategory(false);
    setNewCategoryName('');
    showToast(`Category "${trimmed}" added.`, 'success');
  };

  const handleAddNewBrand = () => {
    const trimmed = newBrandName.trim();
    if (!trimmed) {
      showToast('Enter a brand name.', 'error');
      return;
    }
    const existing = state.brands.find(
      (b) => b.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setBrand(existing.name);
      setAddingBrand(false);
      setNewBrandName('');
      showToast(`Selected existing brand "${existing.name}".`, 'info');
      return;
    }
    updateState((prev) => ({
      ...prev,
      brands: [
        ...prev.brands,
        { id: generateId('BRD'), name: trimmed, status: 'Active' },
      ],
    }));
    setBrand(trimmed);
    setAddingBrand(false);
    setNewBrandName('');
    showToast(`Brand "${trimmed}" added.`, 'success');
  };

  useEffect(() => {
    const src = editingProduct || duplicatingProduct;
    if (!src) {
      resetForm();
      return;
    }
    setName(duplicatingProduct ? `${src.name} (Copy)` : src.name);
    setSku(duplicatingProduct ? `${src.sku}-COPY` : src.sku);
    setBarcode(duplicatingProduct ? '' : src.barcode);
    setProductType(src.productType);
    setCategory(src.category);
    setBrand(src.brand);
    setManufacturer(src.manufacturer || '');
    setUnit(src.unit);
    setDescription(src.description);
    setImageUrl(src.imageUrl || '');
    setStatus(src.status);
    setSellingPrice(String(src.sellingPrice));
    setSalesCurrency(src.salesCurrency);
    const cleanAcc = (val?: string) => (val ? val.replace(/^\[\d+\]\s*/, '') : '');
    setSalesAccount(cleanAcc(src.salesAccount) || SALES_ACCOUNTS[0].name);
    setSalesDescription(src.salesDescription);
    setCostPrice(String(src.costPrice));
    setPurchaseCurrency(src.purchaseCurrency);
    setPurchaseAccount(cleanAcc(src.purchaseAccount) || PURCHASE_ACCOUNTS[0].name);
    setPurchaseDescription(src.purchaseDescription);
    setPreferredVendorId(src.preferredVendorId || '');
    setTrackInventory(src.trackInventory);
    setInventoryAccount(cleanAcc(src.inventoryAccount) || INVENTORY_ACCOUNTS[0].name);
    setReorderPoint(String(src.reorderPoint));
    setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeContext.editProductId, routeContext.duplicateProductId]);

  const handleProductTypeChange = (nextType: ProductType) => {
    setProductType(nextType);
    if (nextType === 'Service') {
      setTrackInventory(false);
    } else {
      setTrackInventory(true);
    }
  };

  const handleSave = (andNew: boolean) => {
    setFormError('');
    const parsedSelling = Number(sellingPrice);
    const parsedCost = Number(costPrice);

    if (!name.trim()) {
      setFormError('Product Name is required.');
      return;
    }
    if (!sku.trim()) {
      setFormError('SKU is required and must be unique.');
      return;
    }
    if (sellingPrice.trim() === '' || Number.isNaN(parsedSelling) || parsedSelling < 0) {
      setFormError('Enter a valid Selling Price.');
      return;
    }
    if (costPrice.trim() === '' || Number.isNaN(parsedCost) || parsedCost < 0) {
      setFormError('Enter a valid Cost Price.');
      return;
    }

    let workingState = state;
    let finalCategory = category;
    let finalBrand = brand;

    if (addingCategory && newCategoryName.trim()) {
      const trimmedCat = newCategoryName.trim();
      const existingCat = workingState.categories.find(
        (c) => c.name.toLowerCase() === trimmedCat.toLowerCase()
      );
      if (existingCat) {
        finalCategory = existingCat.name;
      } else {
        workingState = {
          ...workingState,
          categories: [
            ...workingState.categories,
            { id: generateId('CAT'), name: trimmedCat, status: 'Active' },
          ],
        };
        finalCategory = trimmedCat;
      }
    }

    if (addingBrand && newBrandName.trim()) {
      const trimmedBrand = newBrandName.trim();
      const existingBrand = workingState.brands.find(
        (b) => b.name.toLowerCase() === trimmedBrand.toLowerCase()
      );
      if (existingBrand) {
        finalBrand = existingBrand.name;
      } else {
        workingState = {
          ...workingState,
          brands: [
            ...workingState.brands,
            { id: generateId('BRD'), name: trimmedBrand, status: 'Active' },
          ],
        };
        finalBrand = trimmedBrand;
      }
    }

    const res = saveProduct(
      workingState,
      {
        id: editingProduct?.id,
        name,
        sku,
        barcode: barcode.trim(),
        productType,
        category: finalCategory,
        brand: finalBrand,
        manufacturer: manufacturer.trim() || undefined,
        unit: unit || 'pcs',
        description,
        imageUrl: imageUrl.trim() || undefined,
        sellingPrice: parsedSelling,
        salesCurrency,
        salesAccount,
        salesDescription,
        costPrice: parsedCost,
        purchaseCurrency,
        purchaseAccount,
        purchaseDescription,
        preferredVendorId: preferredVendorId || undefined,
        trackInventory: productType === 'Goods' && trackInventory,
        inventoryAccount,
        reorderPoint: Math.max(0, Number(reorderPoint) || 0),
        openingStockQty: 0,
        openingStockRate: 0,
        openingStockValue: 0,
        status: (status || 'Active') as RecordStatus,
      },
      user?.name ?? 'Demo User'
    );

    if (!res.ok) {
      setFormError(res.error || 'Could not save product.');
      return;
    }

    setAppState(res.state.state);
    showToast(res.message || 'Product saved.', 'success');

    if (andNew) {
      resetForm();
      navigate('product-form');
    } else {
      navigate('product-catalogue');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('product-catalogue')}
            className="p-2 rounded-md bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#1E293B] cursor-pointer"
            aria-label="Back to Product Catalogue"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[#1E293B]">
              {editingProduct ? `Edit Product — ${editingProduct.sku}` : 'Add New Product'}
            </h1>
            <p className="text-xs text-[#64748B]">
              Configure item master, manufacturer, sales &amp; purchase accounts, and inventory tracking
            </p>
          </div>
        </div>
      </div>

      {formError && (
        <div className="px-4 py-3 rounded-md bg-[#DC2626]/10 border border-[#DC2626]/25 text-xs font-medium text-[#DC2626]">
          {formError}
        </div>
      )}

      {/* SECTION 1: BASIC PRODUCT INFORMATION */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="border-b border-[#E2E8F0] pb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#1E293B]">
            Basic Product Information
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#64748B]">Product Type:</span>
            {(['Goods', 'Service'] as ProductType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleProductTypeChange(t)}
                className={`px-3 py-1 rounded-md font-medium border cursor-pointer ${
                  productType === t
                    ? 'bg-[#0F766E] text-white border-[#0D9488]'
                    : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left: Two-column core fields */}
          <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Product Name <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter product name"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                SKU <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Enter unique SKU"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Barcode</label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="EAN / UPC / ISBN"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Category</label>
              {addingCategory ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewCategory();
                      } else if (e.key === 'Escape') {
                        setAddingCategory(false);
                        setNewCategoryName('');
                      }
                    }}
                    placeholder="Enter new category"
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-[#0D9488] rounded-md text-[#1E293B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewCategory}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCategory(false);
                      setNewCategoryName('');
                    }}
                    className="p-2 text-[#64748B] hover:text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer shrink-0"
                    aria-label="Cancel adding category"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <AppSelect
                  value={category}
                  onChange={setCategory}
                  options={state.categories.map((c) => ({ value: c.name, label: c.name }))}
                  placeholder="Add or select category"
                  emptyText="No categories added yet"
                  actionOption={{
                    label: 'Add New Category',
                    onClick: () => {
                      setAddingCategory(true);
                      setNewCategoryName('');
                    },
                  }}
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Brand</label>
              {addingBrand ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewBrand();
                      } else if (e.key === 'Escape') {
                        setAddingBrand(false);
                        setNewBrandName('');
                      }
                    }}
                    placeholder="Enter new brand"
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-[#0D9488] rounded-md text-[#1E293B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewBrand}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingBrand(false);
                      setNewBrandName('');
                    }}
                    className="p-2 text-[#64748B] hover:text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer shrink-0"
                    aria-label="Cancel adding brand"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <AppSelect
                  value={brand}
                  onChange={setBrand}
                  options={state.brands.map((b) => ({ value: b.name, label: b.name }))}
                  placeholder="Add or select brand"
                  emptyText="No brands added yet"
                  actionOption={{
                    label: 'Add New Brand',
                    onClick: () => {
                      setAddingBrand(true);
                      setNewBrandName('');
                    },
                  }}
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Manufacturer
              </label>
              <input
                type="text"
                list="manufacturer-suggestions"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="e.g., Foxconn Electronics / Manufacturing plant name"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
              <datalist id="manufacturer-suggestions">
                {Array.from(
                  new Set(
                    state.products
                      .map((p) => p.manufacturer?.trim())
                      .filter((m): m is string => Boolean(m))
                  )
                )
                  .sort()
                  .map((m) => (
                    <option key={m} value={m} />
                  ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Unit of Measurement
              </label>
              <AppSelect
                value={unit}
                onChange={setUnit}
                placeholder="Select unit"
                options={state.units.map((u) => ({
                  value: u.symbol,
                  label: `${u.name} (${u.symbol})`,
                }))}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Status</label>
              <AppSelect
                value={status}
                onChange={(val) => setStatus(val as RecordStatus)}
                placeholder="Select status"
                options={[
                  { value: 'Active', label: 'Active' },
                  { value: 'Inactive', label: 'Inactive' },
                ]}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Product Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specifications, warranty notes, or technical details"
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Right: Product Image Picker */}
          <div className="md:col-span-4 space-y-3">
            <label className="block text-xs font-semibold text-[#1E293B]">Product Image</label>
            <div className="bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded-lg p-4 flex flex-col items-center gap-3">
              <ProductImage src={imageUrl} alt={name || 'Product'} sizeClass="w-28 h-28" />
              <div className="w-full space-y-2">
                <label className="w-full inline-flex items-center justify-center px-3 py-2 text-xs font-medium text-[#1E293B] bg-white hover:bg-[#F0FDFA] hover:border-[#0D9488] hover:text-[#0F766E] border border-[#E2E8F0] rounded-md cursor-pointer transition-colors">
                  <span>{imageUrl ? 'Change Image' : 'Choose Image File'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setImageUrl(String(reader.result ?? ''));
                      reader.readAsDataURL(file);
                    }}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Or paste image URL"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="text-xs font-medium text-[#DC2626] hover:underline cursor-pointer"
                >
                  Remove image
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 & SECTION 3 SIDE-BY-SIDE: PURCHASE INFORMATION & SALES INFORMATION */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SECTION 2: PURCHASE INFORMATION */}
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#1E293B] border-b border-[#E2E8F0] pb-2.5">
            Purchase Information
          </h2>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Currency</label>
              <AppSelect
                value={purchaseCurrency}
                onChange={setPurchaseCurrency}
                options={[
                  { value: 'INR', label: 'INR (₹)' },
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'EUR', label: 'EUR (€)' },
                ]}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Cost Price <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Purchase Account
              </label>
              <AppSelect
                value={purchaseAccount}
                onChange={setPurchaseAccount}
                options={PURCHASE_ACCOUNTS.map((acc) => ({ value: acc.name, label: acc.name }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Preferred Vendor
              </label>
              <AppSelect
                value={preferredVendorId}
                onChange={setPreferredVendorId}
                options={[
                  { value: '', label: 'Select Supplier' },
                  ...state.suppliers.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Purchase Description
            </label>
            <textarea
              rows={2}
              value={purchaseDescription}
              onChange={(e) => setPurchaseDescription(e.target.value)}
              placeholder="Appears on supplier purchase orders"
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
            />
          </div>
        </section>

        {/* SECTION 3: SALES INFORMATION */}
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#1E293B] border-b border-[#E2E8F0] pb-2.5">
            Sales Information
          </h2>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Currency</label>
              <AppSelect
                value={salesCurrency}
                onChange={setSalesCurrency}
                options={[
                  { value: 'INR', label: 'INR (₹)' },
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'EUR', label: 'EUR (€)' },
                ]}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Selling Price <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Sales Account
            </label>
            <AppSelect
              value={salesAccount}
              onChange={setSalesAccount}
              options={SALES_ACCOUNTS.map((acc) => ({ value: acc.name, label: acc.name }))}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Sales Description
            </label>
            <textarea
              rows={2}
              value={salesDescription}
              onChange={(e) => setSalesDescription(e.target.value)}
              placeholder="Appears on sales orders and customer invoices"
              className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
            />
          </div>
        </section>
      </div>

      {/* SECTION 4: INVENTORY TRACKING */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={productType === 'Service'}
              checked={productType === 'Goods' && trackInventory}
              onChange={(e) => setTrackInventory(e.target.checked)}
              className="w-4 h-4 rounded border-[#E2E8F0] text-[#0D9488] focus:ring-[#0D9488]"
            />
            <span className="text-base font-semibold text-[#1E293B]">
              Track Inventory for this Item
            </span>
          </label>
          {productType === 'Service' && (
            <span className="text-xs text-[#64748B]">
              Inventory tracking is disabled for Service items.
            </span>
          )}
        </div>

        {productType === 'Goods' && trackInventory && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Inventory Account
                </label>
                <AppSelect
                  value={inventoryAccount}
                  onChange={setInventoryAccount}
                  options={INVENTORY_ACCOUNTS.map((acc) => ({ value: acc.name, label: acc.name }))}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Reorder Point
                </label>
                <input
                  type="number"
                  min="0"
                  value={reorderPoint}
                  onChange={(e) => setReorderPoint(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B]"
                />
              </div>
            </div>
            <p className="text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-3 py-2">
              Initial warehouse stock starts at <strong className="text-[#1E293B]">0</strong>. Stock and quantity will be added to the warehouse after creating a <strong className="text-[#1E293B]">Purchase Order</strong> and accepting a <strong className="text-[#1E293B]">Goods Received Note (GRN)</strong>.
            </p>
          </div>
        )}
      </section>

      {/* FORM BUTTONS */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={() => navigate('product-catalogue')}
          className="px-4 py-2 text-sm font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
        >
          Cancel
        </button>
        {!editingProduct && (
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="px-4 py-2 text-sm font-semibold text-[#0D9488] bg-white border border-[#0D9488] rounded-md hover:bg-[#0D9488]/5 cursor-pointer"
          >
            Save and New
          </button>
        )}
        <button
          type="button"
          onClick={() => handleSave(false)}
          className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
        >
          <Check className="w-4 h-4" />
          Save Product
        </button>
      </div>
    </div>
  );
};
