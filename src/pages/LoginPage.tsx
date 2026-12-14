import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  DEMO_ACCOUNTS,
  DemoLoginAccount,
  getActivePortal,
  getPortalUrl,
} from '../services/authService';
import warehouseHeroImg from '../assets/images/warehouse_operations_hero_1797228981393.jpg';

const NAV_LINKS = [
  { label: 'Capabilities', href: '#capabilities' },
  { label: 'Workflows', href: '#workflows' },
  { label: 'Warehouses', href: '#warehouses' },
  { label: 'Pricing Rules', href: '#pricing-rules' },
  { label: 'About', href: '#about-inventory' },
];

export const LoginPage: React.FC = () => {
  const { signIn, showToast } = useApp();
  const activePortal = getActivePortal();
  const portalAccount =
    activePortal === 'manager' || activePortal === 'warehouse' || activePortal === 'admin'
      ? DEMO_ACCOUNTS.find((a) => a.portal === activePortal)
      : undefined;

  const [signInOpen, setSignInOpen] = useState(() => Boolean(portalAccount));
  const [email, setEmail] = useState(() => portalAccount?.email ?? '');
  const [password, setPassword] = useState(() => portalAccount?.password ?? '');
  const [selectedDemoId, setSelectedDemoId] = useState<string>(() => portalAccount?.id ?? '');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    if (activePortal === 'manager') {
      document.title = 'Manager Login · AYKSA Inventory';
    } else if (activePortal === 'warehouse') {
      document.title = 'Warehouse Login · AYKSA Inventory';
    } else {
      document.title = 'AYKSA Inventory';
    }
    return () => {
      document.title = 'AYKSA Inventory';
    };
  }, [activePortal]);

  useEffect(() => {
    if (!signInOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSignInOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [signInOpen]);

  const openSignInModal = (prefillAccount?: DemoLoginAccount) => {
    setForgotMode(false);
    setError('');
    if (prefillAccount) {
      setEmail(prefillAccount.email);
      setPassword(prefillAccount.password);
      setSelectedDemoId(prefillAccount.id);
    }
    setSignInOpen(true);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id.replace(/^#/, ''));
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const result = signIn(email, password, rememberMe);
    if (!result.ok && result.error) {
      setError(result.error);
    }
  };

  const handlePopulateDemo = (account: DemoLoginAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setSelectedDemoId(account.id);
    setError('');
    showToast(
      `${account.label} (${account.badge}) credentials populated. Click Sign In to enter.`,
      'info'
    );
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    showToast(
      `If ${resetEmail} exists, password reset instructions have been queued (demo mode).`,
      'info'
    );
    setForgotMode(false);
    setResetEmail('');
  };

  return (
    <div id="top" className="min-h-screen bg-[#FFFFFF] text-[#1E293B]">
      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('top');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#133A3A] whitespace-nowrap shrink-0"
          >
            AYKSA Inventory
          </a>

          <nav
            aria-label="Inventory sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(item.href);
                }}
                className="hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href={getPortalUrl('manager')}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-white border border-[#E2E8F0] hover:border-[#0F766E]/50 hover:bg-[#F0FDFA] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <span>Manager Login</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={getPortalUrl('warehouse')}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-white border border-[#E2E8F0] hover:border-[#0F766E]/50 hover:bg-[#F0FDFA] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <span>Warehouse Login</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => openSignInModal(portalAccount)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {portalAccount ? portalAccount.portalTitle : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-[#F5F9F8] border-b border-[#E2E8F0]">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-16 sm:py-24 text-center">
          <h1
            className="font-display font-bold tracking-tight text-[#133A3A] text-balance mx-auto max-w-4xl leading-[1.12]"
            style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.5rem)' }}
          >
            Inventory management software designed for Indian businesses
          </h1>

          <p className="mt-5 text-base sm:text-lg text-[#475569] max-w-2xl mx-auto leading-relaxed">
            Manage sales and purchase orders. Track multi-warehouse stock. Automate GRN inward and
            stock transfers. One unified workspace to run all your inventory operations.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => openSignInModal(portalAccount)}
              className="px-6 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {portalAccount ? portalAccount.portalTitle : 'Sign In to Workspace'}
            </button>
            <button
              type="button"
              onClick={() => openSignInModal(DEMO_ACCOUNTS[0])}
              className="px-6 py-3 text-sm font-semibold text-[#0F766E] bg-white border border-[#0F766E]/40 hover:bg-[#F0FDFA] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explore Demo Account
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-[#0F766E]">
            <a
              href={getPortalUrl('manager')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#115E59] hover:underline"
            >
              <span>Open Manager Login in New Tab</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
            <a
              href={getPortalUrl('warehouse')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#115E59] hover:underline"
            >
              <span>Open Warehouse Login in New Tab</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs font-medium text-[#64748B]">
            <span>Multi-Warehouse Control</span>
            <span aria-hidden="true">·</span>
            <span>PO to GRN Auto-Sync</span>
            <span aria-hidden="true">·</span>
            <span>Volume Price Lists</span>
            <span aria-hidden="true">·</span>
            <span>Role-Scoped Operations</span>
          </div>

          <div className="mt-10">
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#115E59] transition-colors cursor-pointer"
            >
              <span>Scroll down about AYKSA Inventory</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 1: Capabilities (Asymmetric Bento Grid) */}
      <section id="capabilities" className="py-16 sm:py-20 bg-white scroll-mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#0F766E]">Platform Architecture</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#1E293B] text-balance">
              Everything required from procurement to final dispatch
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              Every module shares one live stock ledger so balances stay synchronized across
              warehouses, purchase orders, GRN receipts, and sales fulfillment.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">
            <article className="md:col-span-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                  01. Product Master, Variants &amp; Bundles
                </span>
                <h3 className="mt-2 text-xl font-semibold text-[#1E293B]">
                  Structured SKU catalogue with attribute variants and composite kits
                </h3>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed max-w-2xl">
                  Maintain Goods and Services with custom categories, brands, manufacturers, barcodes,
                  and reorder points. Generate Product Groups by color, size, or capacity, and build
                  Product Bundles whose sellable capacity recalculates from real-time component stock.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#64748B]">
                <span>SKU &amp; Barcode Master</span>
                <span aria-hidden="true">·</span>
                <span>Dynamic Variant Matrix</span>
                <span aria-hidden="true">·</span>
                <span>Live Bundle Capacity</span>
              </div>
            </article>

            <article className="bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                  02. Multi-Warehouse Control
                </span>
                <h3 className="mt-2 text-lg font-semibold text-[#1E293B]">
                  Physical, Reserved &amp; Available clarity
                </h3>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  Track exact quantities per warehouse hub. Confirmed sales orders reserve stock
                  automatically without deducting physical inventory until dispatch.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                Bengaluru Central Hub · Mumbai West Fulfillment
              </div>
            </article>

            <article className="bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                  03. PO to GRN Automation
                </span>
                <h3 className="mt-2 text-lg font-semibold text-[#1E293B]">
                  Zero manual inward re-entry
                </h3>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  Approve a purchase order and accept its Goods Received Note in one step. Accepted
                  quantities increment warehouse stock and generate Stock Inward records automatically.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                Accepted = Actual − Damaged
              </div>
            </article>

            <article className="md:col-span-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                  04. Stock Transfers &amp; Outward Sync
                </span>
                <h3 className="mt-2 text-xl font-semibold text-[#1E293B]">
                  Controlled inter-warehouse movement with full audit trail
                </h3>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed max-w-2xl">
                  Move stock from Draft through Approval and Dispatch to partial or full destination
                  Receipt. Dispatched quantities sync directly into Stock Outward and the immutable
                  Stock Ledger while keeping destination availability locked until receipt is confirmed.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#64748B]">
                <span>In-Transit Tracking</span>
                <span aria-hidden="true">·</span>
                <span>Automatic Stock Outward</span>
                <span aria-hidden="true">·</span>
                <span>Partial Receipt Support</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 2: Workflows & Warehouses (Balanced 2-Column Split) */}
      <section
        id="workflows"
        className="py-16 sm:py-20 bg-[#F8FAFC] border-y border-[#E2E8F0] scroll-mt-16"
      >
        <div id="warehouses" className="max-w-6xl mx-auto px-4 sm:px-8 scroll-mt-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 relative rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#133A3A] min-h-[300px]">
              {!heroImgFailed ? (
                <img
                  src={warehouseHeroImg}
                  alt="Organized multi-warehouse shelving and fulfillment operations"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-white bg-gradient-to-br from-[#133A3A] to-[#0F766E]">
                  <Warehouse className="w-12 h-12 text-white/80 mb-3" />
                  <p className="text-sm font-semibold">Multi-Warehouse Fulfillment Hubs</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B2222]/90 via-[#0B2222]/55 to-transparent p-6">
                <p className="text-xs font-semibold text-white/80">
                  Real-Time Warehouse Governance
                </p>
                <p className="mt-1 text-base font-semibold text-white">
                  Track every inward batch, transfer dispatch, and customer shipment across hubs
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#0F766E]">Operational Lifecycle</p>
                <h2 className="mt-1.5 text-2xl font-bold text-[#1E293B]">
                  How inventory flows through AYKSA
                </h2>

                <div className="mt-6 divide-y divide-[#E2E8F0]">
                  <div className="pb-4">
                    <p className="text-sm font-semibold text-[#1E293B] tabular-nums">
                      01. Create Purchase Order
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                      Select supplier, destination warehouse, and purchase price list rules. Approve
                      the PO to queue incoming goods.
                    </p>
                  </div>

                  <div className="py-4">
                    <p className="text-sm font-semibold text-[#1E293B] tabular-nums">
                      02. Inspect &amp; Accept GRN
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                      Record actual received and damaged units. Good units increase warehouse physical
                      stock and generate Stock Inward records automatically.
                    </p>
                  </div>

                  <div className="py-4">
                    <p className="text-sm font-semibold text-[#1E293B] tabular-nums">
                      03. Transfer Across Warehouses
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                      Dispatch approved stock between fulfillment hubs with automatic Stock Outward
                      logging and destination receipt verification.
                    </p>
                  </div>

                  <div className="pt-4">
                    <p className="text-sm font-semibold text-[#1E293B] tabular-nums">
                      04. Reserve, Dispatch &amp; Audit
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                      Confirm sales orders to reserve stock, execute partial or full dispatch, handle
                      returns inspection, and review the immutable Stock Ledger.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Pricing Rules & Price Lists */}
      <section id="pricing-rules" className="py-16 sm:py-20 bg-white scroll-mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-[#0F766E]">Price Lists &amp; Commercial Rules</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#1E293B] text-balance">
              Flexible retail, wholesale, and volume tier pricing
            </h2>
            <p className="mt-3 text-sm text-[#475569] leading-relaxed">
              Define Sales and Purchase price lists linked directly to your Product Catalogue without
              duplicating SKUs. Apply percentage Markup or Markdown rules, override individual item
              rates, configure Round Off methods, and enforce date-bounded validity windows.
            </p>
            <div className="mt-6 space-y-2.5 text-sm text-[#475569]">
              <p>
                <strong className="text-[#1E293B]">Unit Pricing:</strong> Apply consistent Markup,
                Markdown, or Custom Item Prices across selected SKUs.
              </p>
              <p>
                <strong className="text-[#1E293B]">Volume Pricing:</strong> Automatic unit rate
                recalculation as order line quantities cross tier thresholds.
              </p>
              <p>
                <strong className="text-[#1E293B]">Historical Protection:</strong> Existing orders
                preserve their transaction rates even when price lists update or expire.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-white border-b border-[#E2E8F0] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1E293B]">
                Example Price List Rules (INR)
              </span>
              <span className="text-xs text-[#64748B]">Linked to Product Catalogue</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                    <th className="px-5 py-3 font-semibold">Pricing Structure</th>
                    <th className="px-5 py-3 font-semibold">Rule / Tier</th>
                    <th className="px-5 py-3 text-right font-semibold">Base Price</th>
                    <th className="px-5 py-3 text-right font-semibold">Calculated Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#1E293B]">Standard Retail</td>
                    <td className="px-5 py-3 text-[#64748B]">Catalogue Base</td>
                    <td className="px-5 py-3 text-right font-mono text-[#64748B]">₹1,500.00</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#1E293B]">
                      ₹1,500.00
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#1E293B]">Wholesale Markdown</td>
                    <td className="px-5 py-3 text-[#64748B]">Markdown 10% · Nearest Whole</td>
                    <td className="px-5 py-3 text-right font-mono text-[#64748B]">₹1,500.00</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F766E]">
                      ₹1,350.00
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#1E293B]">Distributor Custom</td>
                    <td className="px-5 py-3 text-[#64748B]">Custom Item Price Override</td>
                    <td className="px-5 py-3 text-right font-mono text-[#64748B]">₹1,500.00</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F766E]">
                      ₹1,200.00
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#1E293B]">Bulk Volume Tier 2</td>
                    <td className="px-5 py-3 text-[#64748B]">Qty 10–49 Units</td>
                    <td className="px-5 py-3 text-right font-mono text-[#64748B]">₹1,500.00</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F766E]">
                      ₹1,350.00
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-medium text-[#1E293B]">Bulk Volume Tier 3</td>
                    <td className="px-5 py-3 text-[#64748B]">Qty 50+ Units</td>
                    <td className="px-5 py-3 text-right font-mono text-[#64748B]">₹1,500.00</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F766E]">
                      ₹1,200.00
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: About AYKSA Inventory & Role Access */}
      <section
        id="about-inventory"
        className="py-16 sm:py-20 bg-[#F8FAFC] border-t border-[#E2E8F0] scroll-mt-16"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#0F766E]">About Role-Based Access</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#1E293B]">
                Built for Admins, Managers, and Warehouse Teams
              </h2>
              <p className="mt-2.5 text-sm text-[#475569]">
                Sign in with any role below to inspect live workflows, stock ledgers, and warehouse
                scoping inside AYKSA Inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openSignInModal()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
            >
              <span>Open Sign In</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
            {DEMO_ACCOUNTS.map((acc) => (
              <div
                key={acc.id}
                className="bg-white border border-[#E2E8F0] rounded-lg p-6 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs font-semibold text-[#0F766E]">{acc.badge}</p>
                  <h3 className="mt-1 text-lg font-semibold text-[#1E293B]">{acc.label}</h3>
                  <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{acc.description}</p>
                  <p className="mt-4 text-xs font-mono text-[#475569]">{acc.email}</p>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openSignInModal(acc)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#115E59] cursor-pointer"
                  >
                    <span>Sign in as {acc.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={getPortalUrl(acc.portal)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F766E] whitespace-nowrap"
                  >
                    <span>New Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#133A3A] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <span className="font-display text-base font-bold tracking-tight">AYKSA Inventory</span>
            <p className="mt-1 text-xs text-slate-300">
              Multi-warehouse inventory, procurement, sales fulfillment, and price list control.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(item.href);
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => openSignInModal()}
              className="font-semibold text-white hover:underline whitespace-nowrap cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>

      {/* Sign In Modal (Triggered by User Click on Sign In / Demo Buttons) */}
      {signInOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSignInOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signin-modal-title"
            className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg shadow-xl p-6 sm:p-7 my-auto"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 id="signin-modal-title" className="text-xl font-bold text-[#1E293B]">
                  {forgotMode
                    ? 'Reset your password'
                    : portalAccount
                    ? `${portalAccount.portalTitle} — AYKSA Inventory`
                    : 'Sign in to AYKSA Inventory'}
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  {forgotMode
                    ? 'Enter the email address associated with your workspace account.'
                    : portalAccount
                    ? `${portalAccount.badge} · ${portalAccount.description}`
                    : 'Enter your credentials or select one of the role accounts below.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignInOpen(false)}
                className="p-1.5 rounded-md text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                aria-label="Close sign in dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!forgotMode ? (
              <>
                {error && (
                  <div className="mb-4 px-3.5 py-2.5 rounded-md bg-[#DC2626]/10 border border-[#DC2626]/25 text-xs font-medium text-[#DC2626]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[#1E293B] mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        autoComplete="email"
                        required
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#64748B]/70 focus:outline-none focus:bg-white focus:border-[#0D9488] focus:ring-2 focus:ring-[#0D9488]/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[#1E293B] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        required
                        className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#64748B]/70 focus:outline-none focus:bg-white focus:border-[#0D9488] focus:ring-2 focus:ring-[#0D9488]/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs text-[#64748B] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-[#E2E8F0] text-[#0D9488] focus:ring-[#0D9488]"
                      />
                      Remember Me
                    </label>
                    <button
                      type="button"
                      onClick={() => setForgotMode(true)}
                      className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md transition-colors cursor-pointer"
                  >
                    Sign In
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-[#E2E8F0]">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <p className="text-xs font-semibold text-[#1E293B]">
                      Demo Accounts (click to fill credentials)
                    </p>
                  </div>
                  <div className="space-y-2">
                    {DEMO_ACCOUNTS.map((acc) => {
                      const isSelected = selectedDemoId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          className={`rounded-md border transition-colors flex items-stretch overflow-hidden ${
                            isSelected
                              ? 'bg-[#F0FDFA] border-[#0F766E]'
                              : 'bg-[#F8FAFC] hover:bg-slate-100 border-[#E2E8F0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handlePopulateDemo(acc)}
                            className="flex-1 text-left px-3 py-2.5 cursor-pointer min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#1E293B]">
                                {acc.label}
                              </span>
                              <span className="text-[11px] font-semibold text-[#0F766E]">
                                {acc.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#64748B] font-mono mt-0.5 truncate">
                              {acc.email} / {acc.password}
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-0.5">{acc.description}</p>
                          </button>
                          <a
                            href={getPortalUrl(acc.portal)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open ${acc.portalTitle} in new tab`}
                            className="px-2.5 border-l border-[#E2E8F0] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-[#0F766E] hover:bg-[#0F766E] hover:text-white transition-colors shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Tab</span>
                          </a>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-semibold text-[#1E293B] mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="demo@ayksainventory.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:bg-white focus:border-[#0D9488]"
                  />
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setForgotMode(false)}
                    className="flex-1 py-2.5 px-4 text-sm font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
                  >
                    Send Reset Link
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
