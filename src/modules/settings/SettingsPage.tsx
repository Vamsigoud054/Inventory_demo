import React, { useState } from 'react';
import { Plus, RotateCcw, Shield, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { RecordStatus, RouteId, UserProfile } from '../../types/inventory';
import { formatDateTime, generateId } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';

export const SettingsPage: React.FC<{ routeId: RouteId }> = ({ routeId }) => {
  const {
    user,
    state,
    navigate,
    updateState,
    updateCurrentUser,
    resetDemoData,
    showToast,
  } = useApp();

  // Organization Settings Form State
  const [orgForm, setOrgForm] = useState(state.organization);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Master Data Modal (Units, Categories, Brands)
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [masterName, setMasterName] = useState('');
  const [masterSymbol, setMasterSymbol] = useState('');
  const [masterDesc, setMasterDesc] = useState('');

  // User Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserProfile['role']>('Inventory Manager');
  const [newUserDept, setNewUserDept] = useState('Operations');

  // My Profile state
  const [profileName, setProfileName] = useState(user?.name ?? 'Demo User');
  const [profilePhone, setProfilePhone] = useState(user?.phone ?? '+91 98450 11223');
  const [profileDept, setProfileDept] = useState(user?.department ?? 'Operations');

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault();
    updateState((prev) => ({
      ...prev,
      organization: orgForm,
    }));
    showToast('Organization settings updated.', 'success');
  };

  const handleAddMasterRecord = () => {
    if (!masterName.trim()) {
      showToast('Name is required.', 'error');
      return;
    }
    if (routeId === 'settings-units') {
      if (!masterSymbol.trim()) {
        showToast('Unit symbol is required.', 'error');
        return;
      }
      updateState((prev) => ({
        ...prev,
        units: [
          ...prev.units,
          {
            id: generateId('UNT'),
            name: masterName.trim(),
            symbol: masterSymbol.trim(),
            description: masterDesc.trim(),
            status: 'Active',
          },
        ],
      }));
      showToast(`Unit "${masterName}" added.`, 'success');
    } else if (routeId === 'settings-categories') {
      updateState((prev) => ({
        ...prev,
        categories: [
          ...prev.categories,
          {
            id: generateId('CAT'),
            name: masterName.trim(),
            description: masterDesc.trim(),
            status: 'Active',
          },
        ],
      }));
      showToast(`Category "${masterName}" added.`, 'success');
    } else if (routeId === 'settings-brands') {
      updateState((prev) => ({
        ...prev,
        brands: [
          ...prev.brands,
          {
            id: generateId('BRD'),
            name: masterName.trim(),
            description: masterDesc.trim(),
            status: 'Active',
          },
        ],
      }));
      showToast(`Brand "${masterName}" added.`, 'success');
    }
    setMasterModalOpen(false);
    setMasterName('');
    setMasterSymbol('');
    setMasterDesc('');
  };

  const handleAddUser = () => {
    if (!newUserName.trim() || !newUserEmail.trim()) {
      showToast('Name and email are required.', 'error');
      return;
    }
    const newUser: UserProfile = {
      id: generateId('USR'),
      name: newUserName.trim(),
      email: newUserEmail.trim(),
      role: newUserRole,
      organizationId: state.organization.id,
      organizationName: state.organization.name,
      department: newUserDept,
      status: 'Active',
      lastLoginAt: new Date().toISOString(),
    };
    updateState((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
    }));
    showToast(`User "${newUser.name}" invited.`, 'success');
    setUserModalOpen(false);
    setNewUserName('');
    setNewUserEmail('');
  };

  const settingsTabs: { id: RouteId; label: string }[] = [
    { id: 'settings-organization', label: 'Organization Settings' },
    { id: 'settings-units', label: 'Units' },
    { id: 'settings-categories', label: 'Categories' },
    { id: 'settings-brands', label: 'Brands' },
    { id: 'settings-users', label: 'Users and Permissions' },
  ];

  // MY PROFILE VIEW
  if (routeId === 'user-profile') {
    const canEditProfile = canMutateModule(user, 'profile');
    return (
      <div className="max-w-2xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#1E293B]">My Profile</h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              {canEditProfile
                ? `Manage your personal account details for ${user?.organizationName}`
                : `Personal account details for ${user?.organizationName} (view-only)`}
            </p>
          </div>
          {!canEditProfile && (
            <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md">
              View Only
            </span>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b border-[#E2E8F0]">
            <div className="w-12 h-12 rounded-full bg-[#133A3A] text-white font-bold text-lg flex items-center justify-center">
              {profileName.charAt(0)}
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1E293B]">{profileName}</h2>
              <p className="text-xs text-[#64748B]">
                {user?.email} · Role: {user?.role}
                {user?.assignedWarehouseName ? ` · ${user.assignedWarehouseName}` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Full Name</label>
              <input
                type="text"
                disabled={!canEditProfile}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md disabled:bg-slate-100 disabled:text-[#64748B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Phone</label>
              <input
                type="text"
                disabled={!canEditProfile}
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md disabled:bg-slate-100 disabled:text-[#64748B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Department
              </label>
              <input
                type="text"
                disabled={!canEditProfile}
                value={profileDept}
                onChange={(e) => setProfileDept(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md disabled:bg-slate-100 disabled:text-[#64748B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Organization
              </label>
              <input
                type="text"
                disabled
                value={user?.organizationName ?? state.organization.name}
                className="w-full px-3 py-2 text-sm bg-slate-100 border border-[#E2E8F0] rounded-md text-[#64748B]"
              />
            </div>
          </div>

          {canEditProfile && (
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  updateCurrentUser({
                    name: profileName,
                    phone: profilePhone,
                    department: profileDept,
                  });
                  showToast('Profile saved.', 'success');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#1E293B]">Settings</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Configure organization defaults, item master taxonomies, and team permissions
        </p>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap border-b border-[#E2E8F0] pb-3">
        {settingsTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => navigate(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              routeId === t.id
                ? 'bg-[#133A3A] text-white'
                : 'bg-white text-[#64748B] border border-[#E2E8F0] hover:text-[#1E293B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ORGANIZATION SETTINGS */}
      {routeId === 'settings-organization' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveOrg}
            className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#1E293B] border-b border-[#E2E8F0] pb-2.5">
              Organization Profile &amp; Inventory Rules
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Organization Name
                </label>
                <input
                  type="text"
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Legal Entity Name
                </label>
                <input
                  type="text"
                  value={orgForm.legalName}
                  onChange={(e) => setOrgForm({ ...orgForm, legalName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">GSTIN</label>
                <input
                  type="text"
                  value={orgForm.gstin}
                  onChange={(e) => setOrgForm({ ...orgForm, gstin: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                  Base Currency
                </label>
                <select
                  value={orgForm.defaultCurrency}
                  onChange={(e) =>
                    setOrgForm({
                      ...orgForm,
                      defaultCurrency: e.target.value as 'INR' | 'USD' | 'EUR',
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">Email</label>
                <input
                  type="email"
                  value={orgForm.email}
                  onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">Phone</label>
                <input
                  type="text"
                  value={orgForm.phone}
                  onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">Address</label>
                <input
                  type="text"
                  value={orgForm.address}
                  onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#1E293B] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={orgForm.allowNegativeStock}
                onChange={(e) =>
                  setOrgForm({ ...orgForm, allowNegativeStock: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#E2E8F0] text-[#0D9488]"
              />
              Allow negative stock adjustments (not recommended for strict ledger accounting)
            </label>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
              >
                Save Organization Settings
              </button>
            </div>
          </form>

          <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4 self-start">
            <h2 className="text-base font-semibold text-[#1E293B]">Demo Workspace Reset</h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              All changes are persisted locally in your browser. Use the reset action below to
              restore the initial AYKSA Inventory demonstration dataset.
            </p>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#DC2626] bg-red-50 border border-[#DC2626]/20 rounded-md hover:bg-red-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo Data
            </button>
          </div>
        </div>
      )}

      {/* UNITS / CATEGORIES / BRANDS */}
      {(routeId === 'settings-units' ||
        routeId === 'settings-categories' ||
        routeId === 'settings-brands') && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#1E293B]">
              {routeId === 'settings-units'
                ? 'Units of Measurement'
                : routeId === 'settings-categories'
                ? 'Product Categories'
                : 'Product Brands'}
            </h2>
            <button
              type="button"
              onClick={() => setMasterModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add New
            </button>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Name</th>
                {routeId === 'settings-units' && <th className="px-4 py-3">Symbol</th>}
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(routeId === 'settings-units'
                ? state.units
                : routeId === 'settings-categories'
                ? state.categories
                : state.brands
              ).map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-semibold text-[#1E293B]">{item.name}</td>
                  {routeId === 'settings-units' && (
                    <td className="px-4 py-3 font-mono text-[#64748B]">
                      {'symbol' in item ? String(item.symbol) : '—'}
                    </td>
                  )}
                  <td className="px-4 py-3 text-[#64748B]">{item.description || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge label={item.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (routeId === 'settings-units') {
                          updateState((p) => ({
                            ...p,
                            units: p.units.filter((u) => u.id !== item.id),
                          }));
                        } else if (routeId === 'settings-categories') {
                          updateState((p) => ({
                            ...p,
                            categories: p.categories.filter((c) => c.id !== item.id),
                          }));
                        } else {
                          updateState((p) => ({
                            ...p,
                            brands: p.brands.filter((b) => b.id !== item.id),
                          }));
                        }
                        showToast(`Removed "${item.name}".`, 'info');
                      }}
                      className="p-1.5 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* USERS AND PERMISSIONS */}
      {routeId === 'settings-users' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#1E293B]">
                  Users &amp; Role-Based Access
                </h2>
                <p className="text-xs text-[#64748B]">
                  Assign operational roles across inventory, warehouse, sales, and purchasing teams
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUserModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add User
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Last Active</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {state.users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#1E293B]">{u.name}</p>
                        <p className="text-[11px] text-[#64748B]">{u.email}</p>
                        {u.assignedWarehouseName && (
                          <p className="text-[10px] font-medium text-[#0F766E] mt-0.5">
                            Assigned: {u.assignedWarehouseName}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{u.department || '—'}</td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as UserProfile['role'];
                            updateState((prev) => ({
                              ...prev,
                              users: prev.users.map((usr) =>
                                usr.id === u.id ? { ...usr, role: nextRole } : usr
                              ),
                            }));
                            showToast(`Updated ${u.name}'s role to ${nextRole}.`, 'success');
                          }}
                          className="px-2.5 py-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-xs"
                        >
                          <option value="Admin">Admin</option>
                          <option value="Inventory Manager">Inventory Manager</option>
                          <option value="Warehouse Staff">Warehouse Staff</option>
                          <option value="Sales Executive">Sales Executive</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-[#64748B] tabular-nums">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus: RecordStatus =
                              u.status === 'Active' ? 'Inactive' : 'Active';
                            updateState((prev) => ({
                              ...prev,
                              users: prev.users.map((usr) =>
                                usr.id === u.id ? { ...usr, status: nextStatus } : usr
                              ),
                            }));
                          }}
                          className="cursor-pointer"
                        >
                          <StatusBadge label={u.status} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role Permission Matrix */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5">
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-[#0D9488]" />
              <h3 className="text-sm font-semibold text-[#1E293B]">Role Permissions Matrix</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border border-[#E2E8F0]">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Module Capability</th>
                    <th className="px-3 py-2 text-center">Admin</th>
                    <th className="px-3 py-2 text-center">Inventory Mgr</th>
                    <th className="px-3 py-2 text-center">Warehouse Staff</th>
                    <th className="px-3 py-2 text-center">Sales Exec</th>
                    <th className="px-3 py-2 text-center">Viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {[
                    ['Product Master & Price Lists', 'Full', 'Full', 'Read Only', 'Read', 'Read'],
                    ['Inventory (Full Module CRUD)', 'Full', 'Full', 'Full CRUD', 'Read', 'Read'],
                    ['Purchase Orders, Suppliers & GRN', 'Full', 'Full', 'Read Only', 'Read', 'Read'],
                    ['Sales Orders, Customers & Returns', 'Full', 'Full', 'Read Only', 'Full', 'Read'],
                    ['Reports & Analytics', 'Full', 'Full', 'Read Only', 'Read', 'Read'],
                    ['Organization & Users', 'Full', 'Read', 'None', 'None', 'None'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      <td className="px-3 py-2 font-medium text-[#1E293B]">{row[0]}</td>
                      {row.slice(1).map((cell, idx) => (
                        <td key={idx} className="px-3 py-2 text-center text-[#64748B]">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Taxonomy Modal */}
      <Modal
        open={masterModalOpen}
        onClose={() => setMasterModalOpen(false)}
        title={
          routeId === 'settings-units'
            ? 'Add Unit'
            : routeId === 'settings-categories'
            ? 'Add Category'
            : 'Add Brand'
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMasterModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddMasterRecord}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Save
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Name *</label>
            <input
              type="text"
              value={masterName}
              onChange={(e) => setMasterName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          {routeId === 'settings-units' && (
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Symbol *</label>
              <input
                type="text"
                value={masterSymbol}
                onChange={(e) => setMasterSymbol(e.target.value)}
                placeholder="e.g., pcs, box, kg"
                className="w-full px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Description</label>
            <input
              type="text"
              value={masterDesc}
              onChange={(e) => setMasterDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>

      {/* Add User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title="Add Team Member"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddUser}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Add User
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Full Name *</label>
            <input
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Email *</label>
            <input
              type="email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Role</label>
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserProfile['role'])}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            >
              <option value="Admin">Admin</option>
              <option value="Inventory Manager">Inventory Manager</option>
              <option value="Warehouse Staff">Warehouse Staff</option>
              <option value="Sales Executive">Sales Executive</option>
              <option value="Viewer">Viewer</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Department</label>
            <input
              type="text"
              value={newUserDept}
              onChange={(e) => setNewUserDept(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetDemoData}
        title="Reset Demo Data"
        message="Restore all inventory balances, orders, products, and ledgers back to the initial demonstration dataset?"
        confirmLabel="Reset Demo Data"
      />
    </div>
  );
};
