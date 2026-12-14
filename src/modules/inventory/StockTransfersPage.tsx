import React, { useMemo, useState } from 'react';
import { ArrowRight, Edit3, Eye, PackageCheck, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import {
  createStockTransfer,
  deleteStockTransfer,
  getWarehouseBalance,
  transitionStockTransfer,
  updateStockTransfer,
} from '../../services/inventoryEngine';
import { StockTransfer } from '../../types/inventory';
import { formatDate, todayIsoDate } from '../../utils/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmModal, Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const StockTransfersPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'inventory');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<StockTransfer | null>(null);
  const [viewingTransfer, setViewingTransfer] = useState<StockTransfer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockTransfer | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<StockTransfer | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});

  const activeWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );
  const trackedProducts = useMemo(
    () => state.products.filter((p) => p.trackInventory && p.status === 'Active'),
    [state.products]
  );

  const visibleTransfers = state.transfers;

  const canReceiveTransfer = (trf: StockTransfer): boolean => {
    if (!canEdit) return false;
    if (trf.status !== 'In Transit' && trf.status !== 'Partially Received') return false;
    if (user?.assignedWarehouseId) {
      return trf.destinationWarehouseId === user.assignedWarehouseId;
    }
    const destHasAssignedStaff = state.users.some(
      (u) => u.status === 'Active' && u.assignedWarehouseId === trf.destinationWarehouseId
    );
    return !destHasAssignedStaff;
  };

  const incomingTransfersToAccept = useMemo(
    () => visibleTransfers.filter(canReceiveTransfer),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleTransfers, canEdit, user?.assignedWarehouseId, state.users]
  );

  const canDispatchTransfer = (trf: StockTransfer): boolean => {
    if (!canEdit) return false;
    if (user?.assignedWarehouseId) {
      return trf.sourceWarehouseId === user.assignedWarehouseId;
    }
    return true;
  };

  const awaitingDispatchTransfers = useMemo(
    () =>
      visibleTransfers.filter(
        (trf) =>
          (trf.status === 'Pending Approval' || trf.status === 'Approved') &&
          canDispatchTransfer(trf)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleTransfers, canEdit, user?.assignedWarehouseId]
  );

  const [sourceWh, setSourceWh] = useState('');
  const [destWh, setDestWh] = useState('');
  const [transferDate, setTransferDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<{ productId: string; requestedQty: string }[]>([]);

  const openCreate = () => {
    if (trackedProducts.length === 0) {
      showToast('Add an inventory-tracked product in Product Catalogue first.', 'warning');
      return;
    }
    setEditingTransfer(null);
    setSourceWh(user?.assignedWarehouseId || '');
    setDestWh('');
    setTransferDate(todayIsoDate());
    setNotes('');
    setLines([{ productId: '', requestedQty: '0' }]);
    setCreateOpen(true);
  };

  const openEditTransfer = (trf: StockTransfer) => {
    setEditingTransfer(trf);
    setSourceWh(trf.sourceWarehouseId);
    setDestWh(trf.destinationWarehouseId);
    setTransferDate(trf.transferDate);
    setNotes(trf.notes || '');
    setLines(
      trf.lines.map((l) => ({
        productId: l.productId,
        requestedQty: String(l.requestedQty),
      }))
    );
    setCreateOpen(true);
  };

  const handleSaveTransfer = (dispatchNow: boolean) => {
    const payload = {
      sourceWarehouseId: sourceWh,
      destinationWarehouseId: destWh,
      transferDate,
      notes,
      lines: lines.map((l) => ({
        productId: l.productId,
        requestedQty: Math.max(0, Number(l.requestedQty) || 0),
      })),
      dispatchImmediately: dispatchNow,
    };
    const res = editingTransfer
      ? updateStockTransfer(state, editingTransfer.id, payload, user?.name ?? 'Demo User')
      : createStockTransfer(state, payload, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not save transfer.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Transfer saved.', 'success');
    setCreateOpen(false);
    setEditingTransfer(null);
  };

  const handleDeleteTransfer = (trf: StockTransfer) => {
    const res = deleteStockTransfer(state, trf.id, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Could not delete transfer.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Transfer deleted.', 'info');
  };

  const handleTransition = (
    transferId: string,
    action: 'SUBMIT' | 'APPROVE' | 'APPROVE_AND_DISPATCH' | 'DISPATCH' | 'CANCEL'
  ) => {
    const res = transitionStockTransfer(state, transferId, action, user?.name ?? 'Demo User');
    if (!res.ok) {
      showToast(res.error || 'Action failed.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Transfer updated.', 'success');
  };

  const openReceiveModal = (trf: StockTransfer) => {
    const init: Record<string, string> = {};
    for (const l of trf.lines) {
      init[l.productId] = String(Math.max(0, l.dispatchedQty - l.receivedQty));
    }
    setReceiveQtys(init);
    setReceiveTarget(trf);
  };

  const handleConfirmReceive = () => {
    if (!receiveTarget) return;
    const numericQtys: Record<string, number> = {};
    for (const l of receiveTarget.lines) {
      const pending = Math.max(0, l.dispatchedQty - l.receivedQty);
      const val = Number(receiveQtys[l.productId]);
      numericQtys[l.productId] = Number.isFinite(val) ? Math.max(0, Math.min(pending, val)) : pending;
    }
    const res = transitionStockTransfer(
      state,
      receiveTarget.id,
      'RECEIVE',
      user?.name ?? 'Demo User',
      numericQtys
    );
    if (!res.ok) {
      showToast(res.error || 'Could not receive stock.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Stock received at destination.', 'success');
    setReceiveTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Stock Transfers</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Inter-warehouse transfer lifecycle: Draft → Dispatch (In Transit) → Destination Accept Stock Received
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Stock Transfer
          </button>
        )}
      </div>

      {awaitingDispatchTransfers.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/80">
            <div>
              <h2 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Transfers Pending Dispatch to Destination ({awaitingDispatchTransfers.length})
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Dispatch these transfers to send them In Transit so destination Warehouse Staff can Accept Stock Received.
              </p>
            </div>
          </div>
          <div className="divide-y divide-amber-200/70 bg-white">
            {awaitingDispatchTransfers.map((trf) => {
              const src = state.warehouses.find((w) => w.id === trf.sourceWarehouseId);
              const dst = state.warehouses.find((w) => w.id === trf.destinationWarehouseId);
              return (
                <div
                  key={trf.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#1E293B]">{trf.transferNumber}</span>
                    <span className="inline-flex items-center gap-1 text-[#1E293B] font-medium">
                      <span>{src?.name ?? trf.sourceWarehouseId}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                      <span className="text-[#0F766E] font-semibold">{dst?.name ?? trf.destinationWarehouseId}</span>
                    </span>
                    <StatusBadge label={trf.status} />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleTransition(
                        trf.id,
                        trf.status === 'Approved' ? 'DISPATCH' : 'APPROVE_AND_DISPATCH'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    {trf.status === 'Approved' ? 'Dispatch Stock' : 'Approve & Dispatch'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {incomingTransfersToAccept.length > 0 && (
        <div className="bg-white border border-[#CCFBF1] rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#F0FDFA] border-b border-[#CCFBF1] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
              <h2 className="text-xs font-bold text-[#133A3A] uppercase tracking-wider">
                Incoming Stock Transfers to Accept
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#0F766E] text-white tabular-nums">
                {incomingTransfersToAccept.length} Incoming
              </span>
            </div>
            <p className="text-xs text-[#0F766E]">
              Accept Stock Received to move in-transit items into warehouse stock and Stock Inward.
            </p>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {incomingTransfersToAccept.map((trf) => {
              const src = state.warehouses.find((w) => w.id === trf.sourceWarehouseId);
              const dst = state.warehouses.find((w) => w.id === trf.destinationWarehouseId);
              return (
                <div
                  key={trf.id}
                  className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#0F766E]/10 text-[#0F766E] border border-[#0F766E]/20">
                        {trf.status}
                      </span>
                      <span className="font-mono font-bold text-xs text-[#1E293B]">
                        {trf.transferNumber}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E293B]">
                        <span>{src?.name ?? trf.sourceWarehouseId}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                        <span className="text-[#0F766E] font-semibold">
                          {dst?.name ?? trf.destinationWarehouseId}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                      <span>Dispatched by: {trf.createdBy}</span>
                      <span>Date: {formatDate(trf.transferDate)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {trf.lines.map((l) => {
                        const prod = state.products.find((p) => p.id === l.productId);
                        const pending = Math.max(0, l.dispatchedQty - l.receivedQty);
                        return (
                          <span
                            key={l.productId}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#1E293B]"
                          >
                            <span className="font-mono font-semibold text-[#0F766E]">
                              {prod?.sku ?? 'SKU'}
                            </span>
                            <span>{prod?.name}</span>
                            <span className="text-[#64748B]">·</span>
                            <span className="font-mono font-semibold">{pending} qty</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReceiveModal(trf)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Accept Stock Received
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                <th className="px-4 py-3">Transfer #</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {visibleTransfers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                    No stock transfers recorded yet.
                  </td>
                </tr>
              )}
              {visibleTransfers.map((trf) => {
                const src = state.warehouses.find((w) => w.id === trf.sourceWarehouseId);
                const dst = state.warehouses.find((w) => w.id === trf.destinationWarehouseId);
                return (
                  <tr key={trf.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#1E293B]">
                      {trf.transferNumber}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B]">
                        {src?.name ?? trf.sourceWarehouseId}
                        <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                        {dst?.name ?? trf.destinationWarehouseId}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#64748B] tabular-nums">
                      {formatDate(trf.transferDate)}
                    </td>
                    <td className="px-4 py-3">
                      {trf.lines.map((l) => {
                        const prod = state.products.find((p) => p.id === l.productId);
                        return (
                          <div key={l.productId} className="text-[#1E293B] tabular-nums">
                            {prod?.sku}: {l.requestedQty} req
                            {l.dispatchedQty > 0 ? ` · ${l.dispatchedQty} disp` : ''}
                            {l.receivedQty > 0 ? ` · ${l.receivedQty} rcvd` : ''}
                          </div>
                        );
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={trf.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewingTransfer(trf)}
                          title="View Transfer"
                          className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canDispatchTransfer(trf) && trf.status === 'Draft' && (
                          <button
                            type="button"
                            onClick={() => openEditTransfer(trf)}
                            title="Edit Draft Transfer"
                            className="p-1.5 rounded text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDispatchTransfer(trf) &&
                          (trf.status === 'Pending Approval' || trf.status === 'Draft') && (
                            <button
                              type="button"
                              onClick={() => handleTransition(trf.id, 'APPROVE_AND_DISPATCH')}
                              className="px-2.5 py-1 bg-[#16A34A] hover:bg-[#15803D] text-white rounded font-medium cursor-pointer"
                            >
                              Approve &amp; Dispatch
                            </button>
                          )}
                        {canDispatchTransfer(trf) && trf.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => handleTransition(trf.id, 'DISPATCH')}
                            className="px-2.5 py-1 bg-[#133A3A] text-white rounded font-medium cursor-pointer"
                          >
                            Dispatch Stock
                          </button>
                        )}
                        {!canDispatchTransfer(trf) &&
                          (trf.status === 'Draft' ||
                            trf.status === 'Pending Approval' ||
                            trf.status === 'Approved') && (
                            <span className="px-2 py-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded">
                              Awaiting Dispatch from {src?.name ?? 'Source'}
                            </span>
                          )}
                        {canEdit && (trf.status === 'In Transit' || trf.status === 'Partially Received') && (
                          canReceiveTransfer(trf) ? (
                            <button
                              type="button"
                              onClick={() => openReceiveModal(trf)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#16A34A] hover:bg-[#15803D] text-white rounded font-medium cursor-pointer"
                            >
                              <PackageCheck className="w-3 h-3" />
                              Accept Stock Received
                            </button>
                          ) : (
                            <span className="px-2 py-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded">
                              Awaiting {dst?.name ?? 'Destination'}
                            </span>
                          )
                        )}
                        {canDispatchTransfer(trf) &&
                          trf.status !== 'Received' &&
                          trf.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleTransition(trf.id, 'CANCEL')}
                              className="px-2.5 py-1 bg-white border border-[#E2E8F0] text-[#DC2626] rounded font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        {canEdit && (trf.status === 'Draft' || trf.status === 'Cancelled') && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(trf)}
                            title="Delete Transfer"
                            className="p-1.5 rounded text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Transfer Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setEditingTransfer(null);
        }}
        title={
          editingTransfer
            ? `Edit Stock Transfer ${editingTransfer.transferNumber}`
            : 'Create Stock Transfer'
        }
        subtitle="Dispatching sends stock In Transit and immediately notifies the destination warehouse login to Accept Stock Received."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setEditingTransfer(null);
              }}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSaveTransfer(false)}
              className="px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              {editingTransfer ? 'Update Draft' : 'Save as Draft'}
            </button>
            <button
              type="button"
              onClick={() => handleSaveTransfer(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              Submit &amp; Dispatch Transfer
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Source Warehouse
              </label>
              <AppSelect
                value={sourceWh}
                onChange={setSourceWh}
                size="sm"
                placeholder="Select source warehouse"
                options={activeWarehouses.map((w) => ({ value: w.id, label: w.name }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Destination Warehouse
              </label>
              <AppSelect
                value={destWh}
                onChange={setDestWh}
                size="sm"
                placeholder="Select destination warehouse"
                options={activeWarehouses.map((w) => ({ value: w.id, label: w.name }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Transfer Date
              </label>
              <input
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1E293B]">Transfer Items</span>
              <button
                type="button"
                onClick={() => {
                  if (lines.length < trackedProducts.length) {
                    setLines((prev) => [...prev, { productId: '', requestedQty: '0' }]);
                  }
                }}
                className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
              >
                + Add Product
              </button>
            </div>
            {lines.map((line, idx) => {
              const avail =
                line.productId && sourceWh
                  ? getWarehouseBalance(state, line.productId, sourceWh).availableQty
                  : null;
              return (
                <div key={idx} className="flex items-center gap-2">
                  <AppSelect
                    value={line.productId}
                    onChange={(val) => {
                      const next = [...lines];
                      next[idx].productId = val;
                      setLines(next);
                    }}
                    size="sm"
                    placeholder="Select product"
                    className="flex-1 min-w-0"
                    options={trackedProducts.map((p) => ({
                      value: p.id,
                      label: `${p.name} (${p.sku})`,
                    }))}
                  />
                  <span className="text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                    Avail: {avail === null ? '—' : avail}
                  </span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={line.requestedQty}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                        const next = [...lines];
                        next[idx].requestedQty = clean;
                        setLines(next);
                      }
                    }}
                    onBlur={() => {
                      if (line.requestedQty === '') {
                        const next = [...lines];
                        next[idx].requestedQty = '0';
                        setLines(next);
                      }
                    }}
                    className="w-24 px-2.5 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-[#64748B] hover:text-[#DC2626]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Logistics carrier or dispatch remarks"
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>

      {/* Receive Transfer Modal */}
      <Modal
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        title={
          receiveTarget ? `Accept Stock Received — ${receiveTarget.transferNumber}` : 'Accept Stock Received'
        }
        subtitle="Confirm quantities received at destination warehouse to update warehouse stock and Stock Inward."
        footer={
          <>
            <button
              type="button"
              onClick={() => setReceiveTarget(null)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmReceive}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer"
            >
              Accept Stock Received
            </button>
          </>
        }
      >
        {receiveTarget && (
          <div className="space-y-3">
            {receiveTarget.lines.map((l) => {
              const prod = state.products.find((p) => p.id === l.productId);
              const pending = Math.max(0, l.dispatchedQty - l.receivedQty);
              return (
                <div
                  key={l.productId}
                  className="flex items-center justify-between gap-3 p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#1E293B]">{prod?.name}</p>
                    <p className="text-[#64748B] font-mono">
                      Dispatched: {l.dispatchedQty} · Pending Receipt: {pending}
                    </p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={pending}
                    placeholder="0"
                    value={receiveQtys[l.productId] ?? String(pending)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                        setReceiveQtys((prev) => ({
                          ...prev,
                          [l.productId]: clean,
                        }));
                      }
                    }}
                    onBlur={() => {
                      const current = receiveQtys[l.productId];
                      if (current === '' || Number(current) > pending) {
                        const clamped =
                          current === ''
                            ? '0'
                            : String(Math.max(0, Math.min(pending, Number(current) || 0)));
                        setReceiveQtys((prev) => ({ ...prev, [l.productId]: clamped }));
                      }
                    }}
                    className="w-24 px-2.5 py-1.5 text-right font-mono bg-white border border-[#E2E8F0] rounded-md"
                  />
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* View Transfer Details Modal */}
      <Modal
        open={Boolean(viewingTransfer)}
        onClose={() => setViewingTransfer(null)}
        title={viewingTransfer ? `Stock Transfer ${viewingTransfer.transferNumber}` : ''}
        subtitle={
          viewingTransfer
            ? `${state.warehouses.find((w) => w.id === viewingTransfer.sourceWarehouseId)?.name ?? ''} → ${state.warehouses.find((w) => w.id === viewingTransfer.destinationWarehouseId)?.name ?? ''} · ${formatDate(viewingTransfer.transferDate)}`
            : undefined
        }
        size="lg"
      >
        {viewingTransfer && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge label={viewingTransfer.status} />
              <div className="flex flex-wrap items-center gap-3 text-[#64748B]">
                <span>Created by: {viewingTransfer.createdBy}</span>
                {viewingTransfer.receivedBy && (
                  <span className="text-[#0F766E] font-medium">
                    Received by: {viewingTransfer.receivedBy}
                  </span>
                )}
              </div>
            </div>
            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Requested</th>
                    <th className="px-3 py-2 text-right">Dispatched</th>
                    <th className="px-3 py-2 text-right">Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {viewingTransfer.lines.map((l) => {
                    const p = state.products.find((prod) => prod.id === l.productId);
                    return (
                      <tr key={l.productId}>
                        <td className="px-3 py-2 font-medium text-[#1E293B]">
                          {p?.name ?? l.productId}{' '}
                          {p?.sku && <span className="font-mono text-[#64748B]">({p.sku})</span>}
                        </td>
                        <td className="px-3 py-2 text-right">{l.requestedQty}</td>
                        <td className="px-3 py-2 text-right">{l.dispatchedQty}</td>
                        <td className="px-3 py-2 text-right font-semibold text-[#16A34A]">
                          {l.receivedQty}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {viewingTransfer.notes && (
              <p className="text-[#64748B] bg-[#F8FAFC] p-3 rounded border border-[#E2E8F0]">
                Notes: {viewingTransfer.notes}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDeleteTransfer(deleteTarget)}
        title="Delete Stock Transfer"
        message={`Delete stock transfer "${deleteTarget?.transferNumber}"?`}
        confirmLabel="Delete Transfer"
      />
    </div>
  );
};
