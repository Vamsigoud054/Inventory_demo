import React, { useEffect, useMemo, useState } from 'react';
import { PackageCheck, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { recordGrnReceipt } from '../../services/inventoryEngine';
import { GoodsReceivedNote } from '../../types/inventory';
import { formatDate, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { AppSelect } from '../../components/ui/AppSelect';

export const GrnPage: React.FC = () => {
  const { state, user, routeContext, navigate, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'purchases');

  const scopedWarehouseId = canEdit ? user?.assignedWarehouseId : undefined;

  const receivablePos = useMemo(
    () =>
      state.purchaseOrders.filter(
        (po) =>
          (po.status === 'Approved' || po.status === 'Partially Received') &&
          (!scopedWarehouseId || po.lines.some((l) => l.warehouseId === scopedWarehouseId))
      ),
    [state.purchaseOrders, scopedWarehouseId]
  );

  const pendingApprovalPosCount = useMemo(
    () => state.purchaseOrders.filter((po) => po.status === 'Pending Approval').length,
    [state.purchaseOrders]
  );

  const visibleGrns = useMemo(
    () =>
      scopedWarehouseId
        ? state.grns.filter((g) => g.lines.some((l) => l.warehouseId === scopedWarehouseId))
        : state.grns,
    [state.grns, scopedWarehouseId]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState(routeContext.preselectedPoId || '');
  const [receivedDate, setReceivedDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lineInputs, setLineInputs] = useState<
    Record<string, { actual: string; damaged: string }>
  >({});

  const initPoLines = (poId: string) => {
    setSelectedPoId(poId);
    const po = receivablePos.find((p) => p.id === poId);
    const next: Record<string, { actual: string; damaged: string }> = {};
    if (po) {
      for (const l of po.lines) {
        const remaining = Math.max(0, l.orderedQty - l.receivedAcceptedQty - l.damagedQty);
        next[l.id] = { actual: String(remaining), damaged: '0' };
      }
    }
    setLineInputs(next);
  };

  useEffect(() => {
    if (canEdit && routeContext.preselectedPoId) {
      const target = receivablePos.find((p) => p.id === routeContext.preselectedPoId);
      if (target) {
        initPoLines(target.id);
        setModalOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, routeContext.preselectedPoId]);

  const selectedPo = receivablePos.find((p) => p.id === selectedPoId);
  const selectedPoLines = useMemo(
    () =>
      selectedPo
        ? selectedPo.lines.filter((l) => !scopedWarehouseId || l.warehouseId === scopedWarehouseId)
        : [],
    [selectedPo, scopedWarehouseId]
  );

  const handlePostGrn = () => {
    if (!selectedPo) {
      showToast('Select a pending Purchase Order to accept GRN.', 'error');
      return;
    }

    const lines = selectedPoLines.map((l) => {
      const vals = lineInputs[l.id] ?? { actual: '0', damaged: '0' };
      return {
        poLineId: l.id,
        actualReceivedQty: Math.max(0, Number(vals.actual) || 0),
        damagedQty: Math.max(0, Number(vals.damaged) || 0),
      };
    });

    const res = recordGrnReceipt(
      state,
      { purchaseOrderId: selectedPo.id, receivedDate, notes, lines },
      user?.name ?? 'Demo User'
    );

    if (!res.ok) {
      showToast(res.error || 'Could not post GRN.', 'error');
      return;
    }

    setAppState(res.state);
    showToast(res.message || 'GRN posted.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<GoodsReceivedNote>[] = [
    {
      key: 'grn',
      header: 'GRN #',
      sortValue: (g) => g.grnNumber,
      render: (g) => <span className="font-mono font-semibold text-xs">{g.grnNumber}</span>,
    },
    {
      key: 'po',
      header: 'Purchase Order',
      render: (g) => <span className="font-mono text-xs text-[#0D9488]">{g.poNumber}</span>,
    },
    {
      key: 'sup',
      header: 'Supplier',
      render: (g) => (
        <span className="text-xs font-medium text-[#1E293B]">
          {state.suppliers.find((s) => s.id === g.supplierId)?.name ?? 'Supplier'}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Received Date',
      sortValue: (g) => g.receivedDate,
      render: (g) => <span className="text-xs text-[#64748B]">{formatDate(g.receivedDate)}</span>,
    },
    {
      key: 'breakdown',
      header: 'Received Breakdown (Accepted / Damaged / Missing)',
      render: (g) => (
        <div className="space-y-0.5 text-xs tabular-nums">
          {g.lines.map((l) => {
            const prod = state.products.find((p) => p.id === l.productId);
            const wh = state.warehouses.find((w) => w.id === l.warehouseId);
            return (
              <div key={l.poLineId}>
                <span className="font-mono font-medium">{prod?.sku}</span>
                {wh && <span className="text-[#64748B]"> ({wh.name})</span>}
                <span className="font-mono font-medium">:</span>{' '}
                <span className="text-[#16A34A] font-semibold">{l.acceptedQty} accepted</span>
                {l.damagedQty > 0 && (
                  <span className="text-[#DC2626]"> · {l.damagedQty} damaged</span>
                )}
                {l.missingQty > 0 && (
                  <span className="text-[#F59E0B]"> · {l.missingQty} missing</span>
                )}
              </div>
            );
          })}
        </div>
      ),
    },
    {
      key: 'user',
      header: 'Received By',
      render: (g) => <span className="text-xs text-[#64748B]">{g.receivedBy}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Goods Received Notes (GRN)</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Inspect incoming PO deliveries — only Accepted quantities (Actual − Damaged) update sellable inventory
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            disabled={receivablePos.length === 0}
            onClick={() => {
              initPoLines('');
              setReceivedDate(todayIsoDate());
              setNotes('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Record GRN Receipt
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      {receivablePos.length > 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#F0FDFA] border-b border-[#CCFBF1] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0F766E]" />
              <h2 className="text-xs font-bold text-[#133A3A] uppercase tracking-wider">
                New GRN Queue
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#0F766E] text-white">
                {receivablePos.length} New
              </span>
            </div>
            <p className="text-xs text-[#0F766E]">
              Manager-accepted Purchase Orders fetch here automatically — accept GRN to sync stock into Stock Inward.
            </p>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {receivablePos.map((po) => {
              const sup = state.suppliers.find((s) => s.id === po.supplierId);
              const poVisibleLines = po.lines.filter(
                (l) => !scopedWarehouseId || l.warehouseId === scopedWarehouseId
              );
              return (
                <div
                  key={po.id}
                  className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#0F766E]/10 text-[#0F766E] border border-[#0F766E]/20">
                        {po.status === 'Partially Received' ? 'Pending GRN' : 'New GRN'}
                      </span>
                      <span className="font-mono font-bold text-xs text-[#1E293B]">
                        {po.poNumber}
                      </span>
                      <StatusBadge label={po.status} />
                      <span className="text-xs font-medium text-[#1E293B]">
                        {sup?.name ?? 'Supplier'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                      <span>Created by: {po.createdBy}</span>
                      {po.approvedBy && (
                        <span className="text-[#0F766E] font-medium">
                          Accepted by: {po.approvedBy}
                        </span>
                      )}
                      <span>Order Date: {formatDate(po.orderDate)}</span>
                      <span>Expected: {formatDate(po.expectedDeliveryDate)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {poVisibleLines.map((l) => {
                        const prod = state.products.find((p) => p.id === l.productId);
                        const wh = state.warehouses.find((w) => w.id === l.warehouseId);
                        const remaining = Math.max(
                          0,
                          l.orderedQty - l.receivedAcceptedQty - l.damagedQty
                        );
                        return (
                          <span
                            key={l.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#1E293B]"
                          >
                            <span className="font-mono font-semibold text-[#0F766E]">
                              {prod?.sku ?? 'SKU'}
                            </span>
                            <span>{prod?.name}</span>
                            <span className="text-[#64748B]">·</span>
                            <span className="font-mono font-semibold">{remaining} qty</span>
                            {wh && <span className="text-[#64748B]">({wh.name})</span>}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        initPoLines(po.id);
                        setReceivedDate(todayIsoDate());
                        setNotes('');
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer shrink-0 self-start sm:self-center"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Accept GRN
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#64748B]">
            {pendingApprovalPosCount > 0
              ? `${pendingApprovalPosCount} Purchase Order${pendingApprovalPosCount > 1 ? 's are' : ' is'} awaiting Manager acceptance in Purchase Orders before fetching to GRN.`
              : 'No New GRNs awaiting receipt. Purchase Orders accepted by Manager appear here automatically as a New GRN.'}
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={() => navigate('purchase-orders')}
              className="px-3 py-1.5 text-xs font-semibold text-[#0D9488] bg-[#0D9488]/10 hover:bg-[#0D9488]/15 rounded-md cursor-pointer"
            >
              Go to Purchase Orders
            </button>
          )}
        </div>
      )}

      <DataTable
        data={visibleGrns}
        columns={columns}
        rowKey={(g) => g.id}
        emptyTitle="No GRN receipts accepted yet"
        emptyDescription="Accepted GRNs automatically add stock to warehouses and create Stock Inward records."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Goods Received Note (GRN)"
        subtitle="Compare ordered quantities with actual received and damaged units. Accepted units automatically enter warehouse stock and Stock Inward."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePostGrn}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer"
            >
              Accept GRN &amp; Sync Stock Inward
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Purchase Order *
              </label>
              <AppSelect
                value={selectedPoId}
                onChange={initPoLines}
                size="sm"
                placeholder="Select purchase order"
                options={receivablePos.map((po) => {
                  const sup = state.suppliers.find((s) => s.id === po.supplierId);
                  return {
                    value: po.id,
                    label: `${po.poNumber} — ${sup?.name ?? 'Supplier'} (${po.status})`,
                  };
                })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Received Date
              </label>
              <input
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          {selectedPo && (
            <div className="border border-[#E2E8F0] rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Warehouse</th>
                    <th className="px-3 py-2 text-right">Remaining</th>
                    <th className="px-3 py-2 text-right">Actual Received</th>
                    <th className="px-3 py-2 text-right">Damaged</th>
                    <th className="px-3 py-2 text-right">Accepted</th>
                    <th className="px-3 py-2 text-right">Missing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {selectedPoLines.map((l) => {
                    const prod = state.products.find((p) => p.id === l.productId);
                    const wh = state.warehouses.find((w) => w.id === l.warehouseId);
                    const remaining = Math.max(
                      0,
                      l.orderedQty - l.receivedAcceptedQty - l.damagedQty
                    );
                    const rawVal = lineInputs[l.id] ?? { actual: String(remaining), damaged: '0' };
                    const actualNum = Math.max(0, Math.min(remaining, Number(rawVal.actual) || 0));
                    const damagedNum = Math.max(0, Math.min(actualNum, Number(rawVal.damaged) || 0));
                    const accepted = Math.max(0, actualNum - damagedNum);
                    const missing = Math.max(0, remaining - actualNum);

                    return (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-medium text-[#1E293B]">
                          {prod?.name} <span className="font-mono text-[#64748B]">({prod?.sku})</span>
                        </td>
                        <td className="px-3 py-2 text-[#64748B]">{wh?.name}</td>
                        <td className="px-3 py-2 text-right font-mono">{remaining}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max={remaining}
                            placeholder="0"
                            value={rawVal.actual}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d+$/.test(raw)) {
                                const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                setLineInputs((prev) => ({
                                  ...prev,
                                  [l.id]: {
                                    actual: clean,
                                    damaged: rawVal.damaged,
                                  },
                                }));
                              }
                            }}
                            onBlur={() => {
                              const clampedActual = Math.max(
                                0,
                                Math.min(remaining, Number(rawVal.actual) || 0)
                              );
                              const clampedDamaged = Math.max(
                                0,
                                Math.min(clampedActual, Number(rawVal.damaged) || 0)
                              );
                              setLineInputs((prev) => ({
                                ...prev,
                                [l.id]: {
                                  actual: String(clampedActual),
                                  damaged: String(clampedDamaged),
                                },
                              }));
                            }}
                            className="w-20 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max={actualNum}
                            placeholder="0"
                            value={rawVal.damaged}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '' || /^\d+$/.test(raw)) {
                                const clean = raw.length > 1 ? raw.replace(/^0+/, '') || '0' : raw;
                                setLineInputs((prev) => ({
                                  ...prev,
                                  [l.id]: {
                                    actual: rawVal.actual,
                                    damaged: clean,
                                  },
                                }));
                              }
                            }}
                            onBlur={() => {
                              const clampedDamaged = Math.max(
                                0,
                                Math.min(actualNum, Number(rawVal.damaged) || 0)
                              );
                              setLineInputs((prev) => ({
                                ...prev,
                                [l.id]: {
                                  actual: String(actualNum),
                                  damaged: String(clampedDamaged),
                                },
                              }));
                            }}
                            className="w-20 px-2 py-1 text-right font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-[#16A34A]">
                          {accepted}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#F59E0B]">
                          {missing}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Inspection / Delivery Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Challan #, transporter remarks, or damaged box note..."
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
