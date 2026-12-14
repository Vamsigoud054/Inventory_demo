import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Edit3,
  Eye,
  FileText,
  Globe,
  Info,
  Mail,
  Phone,
  Plus,
  Smartphone,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { Customer, CustomerDocument, RecordStatus } from '../../types/inventory';
import { formatCurrency, formatDate, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';

const SALUTATIONS = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.'];
const CURRENCIES = [
  { code: 'INR', label: 'Indian Rupee' },
  { code: 'USD', label: 'US Dollar' },
  { code: 'EUR', label: 'Euro' },
];
const PAYMENT_TERMS = [
  'Due on Receipt',
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
  'Due end of the month',
  'Due end of next month',
];

const MAX_DOC_FILES = 10;
const MAX_DOC_SIZE_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CustomersPage: React.FC = () => {
  const { state, user, updateState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');
  const currency = state.organization.defaultCurrency;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Customer | null>(null);
  const [displaySuggestionsOpen, setDisplaySuggestionsOpen] = useState(false);
  const [displayNameError, setDisplayNameError] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Primary & Identity fields
  const [salutation, setSalutation] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [workPhone, setWorkPhone] = useState('');
  const [mobile, setMobile] = useState('');

  // Tax, Commercial & Billing fields
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');
  const [customerCurrency, setCustomerCurrency] = useState<string>(currency || 'INR');
  const [paymentTerms, setPaymentTerms] = useState('Due on Receipt');
  const [priceListId, setPriceListId] = useState('');
  const [documents, setDocuments] = useState<CustomerDocument[]>([]);

  // Organization & Social fields
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [twitterHandle, setTwitterHandle] = useState('');
  const [skypeHandle, setSkypeHandle] = useState('');
  const [facebookHandle, setFacebookHandle] = useState('');

  // Address & Status
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [status, setStatus] = useState<RecordStatus>('Active');

  const activeSalesPriceLists = useMemo(
    () =>
      state.priceLists.filter(
        (pl) => pl.status === 'Active' && pl.priceListType === 'Sales'
      ),
    [state.priceLists]
  );

  const displayNameSuggestions = useMemo(() => {
    const candidates = new Set<string>();
    const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
    const salutedName = [salutation.trim(), firstName.trim(), lastName.trim()]
      .filter(Boolean)
      .join(' ');
    const reversedName =
      firstName.trim() && lastName.trim()
        ? `${lastName.trim()}, ${firstName.trim()}`
        : '';

    if (companyName.trim()) candidates.add(companyName.trim());
    if (fullName) candidates.add(fullName);
    if (salutedName) candidates.add(salutedName);
    if (reversedName) candidates.add(reversedName);

    return Array.from(candidates);
  }, [salutation, firstName, lastName, companyName]);

  const openCreate = () => {
    setEditing(null);
    setSalutation('');
    setFirstName('');
    setLastName('');
    setCompanyName('');
    setDisplayName('');
    setDisplayNameError(false);
    setDisplaySuggestionsOpen(false);
    setEmail('');
    setWorkPhone('');
    setMobile('');
    setPan('');
    setGstin('');
    setCustomerCurrency(currency || 'INR');
    setPaymentTerms('Due on Receipt');
    setPriceListId('');
    setDocuments([]);
    setWebsiteUrl('');
    setDepartment('');
    setDesignation('');
    setTwitterHandle('');
    setSkypeHandle('');
    setFacebookHandle('');
    setBillingAddress('');
    setShippingAddress('');
    setStatus('Active');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    const parts = (c.name || '').trim().split(/\s+/);
    const derivedFirst = c.firstName ?? (parts[0] || '');
    const derivedLast = c.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : '');

    setEditing(c);
    setSalutation(c.salutation || '');
    setFirstName(derivedFirst);
    setLastName(derivedLast);
    setCompanyName(c.companyName || '');
    setDisplayName(c.displayName || c.companyName || c.name || '');
    setDisplayNameError(false);
    setDisplaySuggestionsOpen(false);
    setEmail(c.email || '');
    setWorkPhone(c.workPhone || '');
    setMobile(c.mobile || c.phone || '');
    setPan(c.pan || '');
    setGstin(c.gstin || '');
    setCustomerCurrency(c.currency || currency || 'INR');
    setPaymentTerms(c.paymentTerms || 'Due on Receipt');
    setPriceListId(c.priceListId || '');
    setDocuments(c.documents || []);
    setWebsiteUrl(c.websiteUrl || '');
    setDepartment(c.department || '');
    setDesignation(c.designation || '');
    setTwitterHandle(c.twitterHandle || '');
    setSkypeHandle(c.skypeHandle || '');
    setFacebookHandle(c.facebookHandle || '');
    setBillingAddress(c.billingAddress || '');
    setShippingAddress(c.shippingAddress || '');
    setStatus(c.status);
    setModalOpen(true);
  };

  const handleDocumentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    const remainingSlots = MAX_DOC_FILES - documents.length;
    if (remainingSlots <= 0) {
      showToast('You can upload a maximum of 10 files per customer.', 'warning');
      return;
    }

    const filesToProcess = selectedFiles.slice(0, remainingSlots);
    if (selectedFiles.length > remainingSlots) {
      showToast(`Only the first ${remainingSlots} file(s) were added (max 10 files).`, 'warning');
    }

    filesToProcess.forEach((file) => {
      if (file.size > MAX_DOC_SIZE_BYTES) {
        showToast(`"${file.name}" exceeds the 10MB file size limit.`, 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const doc: CustomerDocument = {
          id: generateId('DOC'),
          name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
          dataUrl: reader.result,
        };
        setDocuments((prev) =>
          prev.length >= MAX_DOC_FILES ? prev : [...prev, doc]
        );
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSave = () => {
    const trimmedDisplay = displayName.trim();
    if (!trimmedDisplay) {
      setDisplayNameError(true);
      showToast('Enter the Display Name of your customer.', 'error');
      return;
    }

    const fullContactName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
    const resolvedName = fullContactName || trimmedDisplay;
    const resolvedCompany = companyName.trim() || trimmedDisplay;
    const resolvedPhone = mobile.trim() || workPhone.trim();
    const matchedPl = priceListId
      ? activeSalesPriceLists.find((pl) => pl.id === priceListId)
      : undefined;

    const record: Customer = {
      id: editing ? editing.id : generateId('CUS'),
      name: resolvedName,
      salutation: salutation.trim() || undefined,
      firstName: firstName.trim() || undefined,
      lastName: lastName.trim() || undefined,
      displayName: trimmedDisplay,
      companyName: resolvedCompany,
      email: email.trim(),
      phone: resolvedPhone,
      workPhone: workPhone.trim() || undefined,
      mobile: mobile.trim() || undefined,
      pan: pan.trim().toUpperCase() || undefined,
      gstin: gstin.trim().toUpperCase() || undefined,
      currency: customerCurrency || 'INR',
      paymentTerms: paymentTerms || 'Due on Receipt',
      priceListId: matchedPl?.id || undefined,
      priceListName: matchedPl?.name || undefined,
      documents: documents.length > 0 ? documents : undefined,
      websiteUrl: websiteUrl.trim() || undefined,
      department: department.trim() || undefined,
      designation: designation.trim() || undefined,
      twitterHandle: twitterHandle.trim() || undefined,
      skypeHandle: skypeHandle.trim() || undefined,
      facebookHandle: facebookHandle.trim() || undefined,
      billingAddress: billingAddress.trim(),
      shippingAddress: shippingAddress.trim() || billingAddress.trim(),
      status,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      customers: editing
        ? prev.customers.map((c) => (c.id === editing.id ? record : c))
        : [record, ...prev.customers],
    }));
    showToast(editing ? 'Customer updated.' : 'Customer added.', 'success');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Customers</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage B2B buyers, contacts, tax &amp; payment terms, price lists, documents, and order history
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.customers.map((cust) => {
          const orders = state.salesOrders.filter((so) => so.customerId === cust.id);
          const totalSpent = orders
            .filter((o) => o.status !== 'Cancelled')
            .reduce((s, o) => s + o.grandTotal, 0);
          const primaryContactLabel = [cust.salutation, cust.name].filter(Boolean).join(' ');

          return (
            <div
              key={cust.id}
              className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-slate-100 text-[#133A3A] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#1E293B] truncate">
                        {cust.displayName || cust.companyName}
                      </h2>
                      <p className="text-xs text-[#64748B] truncate">
                        {cust.companyName}
                        {primaryContactLabel && primaryContactLabel !== cust.companyName
                          ? ` · ${primaryContactLabel}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <StatusBadge label={cust.status} />
                </div>

                <div className="mt-3 text-xs text-[#64748B] space-y-1">
                  {cust.email && <p className="truncate">{cust.email}</p>}
                  {(cust.mobile || cust.workPhone || cust.phone) && (
                    <p className="truncate">
                      {cust.mobile || cust.phone}
                      {cust.workPhone && cust.mobile && cust.workPhone !== cust.mobile
                        ? ` · Work: ${cust.workPhone}`
                        : ''}
                    </p>
                  )}
                  {(cust.designation || cust.department) && (
                    <p className="truncate">
                      {[cust.designation, cust.department].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {(cust.pan || cust.gstin) && (
                    <p className="font-mono text-[11px] truncate">
                      {cust.pan ? `PAN: ${cust.pan}` : ''}
                      {cust.pan && cust.gstin ? ' · ' : ''}
                      {cust.gstin ? `GSTIN: ${cust.gstin}` : ''}
                    </p>
                  )}
                  {(cust.paymentTerms || cust.priceListName) && (
                    <p className="truncate text-[#0F766E] font-medium">
                      {[cust.paymentTerms, cust.priceListName].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {cust.billingAddress && (
                    <p className="truncate">Billing: {cust.billingAddress}</p>
                  )}
                  {cust.documents && cust.documents.length > 0 && (
                    <p className="text-[11px] text-[#64748B]">
                      {cust.documents.length} attached document(s)
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                <div className="tabular-nums">
                  <span className="text-[#64748B]">{orders.length} orders · </span>
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {formatCurrency(totalSpent, currency)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistoryTarget(cust)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[#1E293B] cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Details
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(cust)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[#1E293B] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Customer Details & Order History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={
          historyTarget
            ? `${historyTarget.displayName || historyTarget.companyName} — Details & Orders`
            : ''
        }
        size="lg"
      >
        {historyTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
              <div>
                <span className="text-[#64748B]">Primary Contact:</span>{' '}
                <span className="font-medium text-[#1E293B]">
                  {[historyTarget.salutation, historyTarget.name].filter(Boolean).join(' ')}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Company:</span>{' '}
                <span className="font-medium text-[#1E293B]">{historyTarget.companyName}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Email:</span>{' '}
                <span className="font-medium text-[#1E293B]">{historyTarget.email || '—'}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Phone:</span>{' '}
                <span className="font-medium text-[#1E293B]">
                  {[historyTarget.workPhone && `Work: ${historyTarget.workPhone}`, historyTarget.mobile && `Mobile: ${historyTarget.mobile}`]
                    .filter(Boolean)
                    .join(' · ') || historyTarget.phone || '—'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">PAN / GSTIN:</span>{' '}
                <span className="font-mono font-medium text-[#1E293B]">
                  {[historyTarget.pan, historyTarget.gstin].filter(Boolean).join(' / ') || '—'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Currency &amp; Terms:</span>{' '}
                <span className="font-medium text-[#1E293B]">
                  {historyTarget.currency || currency} · {historyTarget.paymentTerms || 'Due on Receipt'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Price List:</span>{' '}
                <span className="font-medium text-[#1E293B]">
                  {historyTarget.priceListName || 'Standard Selling Price'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Dept / Designation:</span>{' '}
                <span className="font-medium text-[#1E293B]">
                  {[historyTarget.department, historyTarget.designation].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
              {historyTarget.websiteUrl && (
                <div>
                  <span className="text-[#64748B]">Website:</span>{' '}
                  <span className="font-medium text-[#0F766E]">{historyTarget.websiteUrl}</span>
                </div>
              )}
              {(historyTarget.twitterHandle || historyTarget.skypeHandle || historyTarget.facebookHandle) && (
                <div>
                  <span className="text-[#64748B]">Social:</span>{' '}
                  <span className="font-medium text-[#1E293B]">
                    {[
                      historyTarget.twitterHandle && `X: ${historyTarget.twitterHandle}`,
                      historyTarget.skypeHandle && `Skype: ${historyTarget.skypeHandle}`,
                      historyTarget.facebookHandle && `FB: ${historyTarget.facebookHandle}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              {historyTarget.documents && historyTarget.documents.length > 0 && (
                <div className="sm:col-span-2 pt-1">
                  <span className="text-[#64748B] block mb-1">Attached Documents:</span>
                  <div className="flex flex-wrap gap-2">
                    {historyTarget.documents.map((doc) => (
                      <a
                        key={doc.id}
                        href={doc.dataUrl}
                        download={doc.name}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-[#E2E8F0] text-[#0F766E] hover:underline"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{doc.name}</span>
                        <span className="text-[#64748B]">({formatBytes(doc.size)})</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3.5 py-2.5">Order #</th>
                    <th className="px-3.5 py-2.5">Date</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {state.salesOrders.filter((o) => o.customerId === historyTarget.id).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-6 text-center text-[#64748B]">
                        No sales orders placed by this customer yet.
                      </td>
                    </tr>
                  ) : (
                    state.salesOrders
                      .filter((o) => o.customerId === historyTarget.id)
                      .map((o) => (
                        <tr key={o.id}>
                          <td className="px-3.5 py-2.5 font-mono font-semibold">{o.orderNumber}</td>
                          <td className="px-3.5 py-2.5 text-[#64748B]">{formatDate(o.orderDate)}</td>
                          <td className="px-3.5 py-2.5">
                            <StatusBadge label={o.status} />
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold">
                            {formatCurrency(o.grandTotal, currency)}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'New Customer'}
        subtitle="Capture complete primary contact, billing, tax, commercial terms, documents, and social details"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              Save Customer
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Primary Contact */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B] flex items-center gap-1.5">
              <span>Primary Contact</span>
              <span title="Main contact person for quotes, orders, and invoices">
                <Info className="w-3.5 h-3.5 text-[#64748B]" />
              </span>
            </label>
            <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={salutation}
                onChange={(e) => setSalutation(e.target.value)}
                aria-label="Salutation"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
              >
                <option value="">Salutation</option>
                {SALUTATIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First Name"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last Name"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Company Name */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Company Name
            </label>
            <div className="sm:col-span-9">
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Company or business legal name"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Display Name * */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
            <label
              className={`sm:col-span-3 sm:pt-2 text-xs font-medium flex items-center gap-1.5 ${
                displayNameError ? 'text-[#DC2626]' : 'text-[#1E293B]'
              }`}
            >
              <span>
                Display Name<span className="text-[#DC2626]">*</span>
              </span>
              <span title="Name displayed on sales orders, invoices, and reports">
                <Info className="w-3.5 h-3.5 text-[#64748B]" />
              </span>
            </label>
            <div className="sm:col-span-9 relative">
              <div className="relative">
                <input
                  type="text"
                  value={displayName}
                  onFocus={() => setDisplaySuggestionsOpen(true)}
                  onBlur={() => setTimeout(() => setDisplaySuggestionsOpen(false), 150)}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (e.target.value.trim()) setDisplayNameError(false);
                  }}
                  placeholder="Select or type to add"
                  className={`w-full pl-3 pr-9 py-2 text-xs bg-white border rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none ${
                    displayNameError
                      ? 'border-[#DC2626] focus:border-[#DC2626]'
                      : 'border-[#E2E8F0] focus:border-[#0D9488]'
                  }`}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setDisplaySuggestionsOpen((prev) => !prev);
                  }}
                  aria-label="Show display name suggestions"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
              {displaySuggestionsOpen && displayNameSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-[#E2E8F0] rounded-md shadow-lg z-30 py-1 max-h-40 overflow-y-auto">
                  {displayNameSuggestions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setDisplayName(option);
                        setDisplayNameError(false);
                        setDisplaySuggestionsOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-[#1E293B] hover:bg-[#F0FDFA] hover:text-[#0F766E] cursor-pointer"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}
              {displayNameError && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[#DC2626]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Enter the Display Name of your customer.</span>
                </p>
              )}
            </div>
          </div>

          {/* Email Address */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B] flex items-center gap-1.5">
              <span>Email Address</span>
              <span title="Primary email for order confirmations and invoices">
                <Info className="w-3.5 h-3.5 text-[#64748B]" />
              </span>
            </label>
            <div className="sm:col-span-9 relative">
              <Mail className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@company.com"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Phone (Work Phone & Mobile) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B] flex items-center gap-1.5">
              <span>Phone</span>
              <span title="Work phone and mobile number">
                <Info className="w-3.5 h-3.5 text-[#64748B]" />
              </span>
            </label>
            <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={workPhone}
                  onChange={(e) => setWorkPhone(e.target.value)}
                  placeholder="Work Phone"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div className="relative">
                <Smartphone className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="Mobile"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>
          </div>

          {/* PAN & GSTIN */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center pt-2 border-t border-[#E2E8F0]">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B] flex items-center gap-1.5">
              <span>PAN</span>
              <span title="10-character Permanent Account Number">
                <Info className="w-3.5 h-3.5 text-[#64748B]" />
              </span>
            </label>
            <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                placeholder="ABCDE1234F"
                maxLength={10}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="GSTIN (Optional)"
                maxLength={15}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Currency */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">Currency</label>
            <div className="sm:col-span-9">
              <select
                value={customerCurrency}
                onChange={(e) => setCustomerCurrency(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Payment Terms */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Payment Terms
            </label>
            <div className="sm:col-span-9">
              <select
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
              >
                {PAYMENT_TERMS.map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Price List */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Price List
            </label>
            <div className="sm:col-span-9">
              <select
                value={priceListId}
                onChange={(e) => setPriceListId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
              >
                <option value="">Select a Price List</option>
                {activeSalesPriceLists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name} ({pl.pricingScheme === 'Volume Pricing' ? 'Volume' : pl.pricingMethod})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Documents */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
            <label className="sm:col-span-3 sm:pt-2 text-xs font-medium text-[#1E293B]">
              Documents
            </label>
            <div className="sm:col-span-9 space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleDocumentUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1E293B] bg-white border border-dashed border-[#CBD5E1] hover:border-[#0D9488] hover:text-[#0F766E] rounded-md cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload File</span>
              </button>
              <p className="text-[11px] text-[#64748B]">
                You can upload a maximum of 10 files, 10MB each
              </p>
              {documents.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {documents.map((doc) => (
                    <span
                      key={doc.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#1E293B]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span className="max-w-[180px] truncate">{doc.name}</span>
                      <span className="text-[11px] text-[#64748B]">({formatBytes(doc.size)})</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDocuments((prev) => prev.filter((item) => item.id !== doc.id))
                        }
                        aria-label={`Remove ${doc.name}`}
                        className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Website URL, Department, Designation */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center pt-2 border-t border-[#E2E8F0]">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Website URL
            </label>
            <div className="sm:col-span-9 relative">
              <Globe className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="ex: www.ayksa.com"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Department
            </label>
            <div className="sm:col-span-9">
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Procurement / Operations"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Designation
            </label>
            <div className="sm:col-span-9">
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Purchasing Manager"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Social Handles: X, Skype Name/Number, Facebook */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
            <label className="sm:col-span-3 sm:pt-2 text-xs font-medium text-[#1E293B]">X</label>
            <div className="sm:col-span-9">
              <div className="flex items-stretch border border-[#E2E8F0] rounded-md overflow-hidden focus-within:border-[#0D9488]">
                <span className="px-3 flex items-center justify-center bg-[#F8FAFC] border-r border-[#E2E8F0] text-xs font-bold text-[#1E293B]">
                  𝕏
                </span>
                <input
                  type="text"
                  value={twitterHandle}
                  onChange={(e) => setTwitterHandle(e.target.value)}
                  placeholder="username"
                  className="flex-1 px-3 py-2 text-xs bg-white text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-[#64748B]">https://x.com/</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Skype Name/Number
            </label>
            <div className="sm:col-span-9">
              <div className="flex items-stretch border border-[#E2E8F0] rounded-md overflow-hidden focus-within:border-[#0D9488]">
                <span className="px-2.5 flex items-center justify-center bg-[#F8FAFC] border-r border-[#E2E8F0]">
                  <span className="w-4 h-4 rounded-full bg-[#00AFF0] text-white text-[10px] font-bold flex items-center justify-center">
                    S
                  </span>
                </span>
                <input
                  type="text"
                  value={skypeHandle}
                  onChange={(e) => setSkypeHandle(e.target.value)}
                  placeholder="Skype ID or phone number"
                  className="flex-1 px-3 py-2 text-xs bg-white text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">
              Facebook
            </label>
            <div className="sm:col-span-9">
              <div className="flex items-stretch border border-[#E2E8F0] rounded-md overflow-hidden focus-within:border-[#0D9488]">
                <span className="px-2.5 flex items-center justify-center bg-[#F8FAFC] border-r border-[#E2E8F0]">
                  <span className="w-4 h-4 rounded-full bg-[#1877F2] text-white text-[11px] font-bold flex items-center justify-center">
                    f
                  </span>
                </span>
                <input
                  type="text"
                  value={facebookHandle}
                  onChange={(e) => setFacebookHandle(e.target.value)}
                  placeholder="Facebook profile or page"
                  className="flex-1 px-3 py-2 text-xs bg-white text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Billing, Shipping & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start pt-2 border-t border-[#E2E8F0]">
            <label className="sm:col-span-3 sm:pt-2 text-xs font-medium text-[#1E293B]">
              Billing Address
            </label>
            <div className="sm:col-span-9">
              <input
                type="text"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="Street, city, state, PIN code"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
            <label className="sm:col-span-3 sm:pt-2 text-xs font-medium text-[#1E293B]">
              Shipping Address
            </label>
            <div className="sm:col-span-9">
              <input
                type="text"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Leave blank to copy billing address"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start sm:items-center">
            <label className="sm:col-span-3 text-xs font-medium text-[#1E293B]">Status</label>
            <div className="sm:col-span-9">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RecordStatus)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#1E293B] focus:outline-none focus:border-[#0D9488]"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
