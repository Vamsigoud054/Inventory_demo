import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canMutateModule } from '../../services/authService';
import { recordSalesReturn } from '../../services/inventoryEngine';
import { SalesReturn } from '../../types/inventory';
import { formatDate, todayIsoDate } from '../../utils/formatters';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { AppSelect } from '../../components/ui/AppSelect';

export const SalesReturnsPage: React.FC = () => {
  const { state, user, setAppState, showToast } = useApp();
  const canEdit = canMutateModule(user, 'sales');

  const returnableOrders = useMemo(
    () =>
      state.salesOrders.filter(
        (so) =>
          so.status === 'Fulfilled' ||
          so.status === 'Partially Fulfilled' ||
          so.status === 'Dispatched' ||
          so.status === 'Partially Dispatched' ||
          so.status === 'Delivered'
      ),
    [state.salesOrders]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [returnDate, setReturnDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lineInputs, setLineInputs] = useState<
    Record<string, { qty: number; condition: 'Good - Restock' | 'Damaged'; reason: string }>
  >({});

  const selectedOrder = returnableOrders.find((o) => o.id === selectedOrderId);

  const initOrderLines = (orderId: string) => {
    setSelectedOrderId(orderId);
    const ord = returnableOrders.find((o) => o.id === orderId);
    const next: Record<
      string,
      { qty: number; condition: 'Good - Restock' | 'Damaged'; reason: string }
    > = {};
    if (ord) {
      for (const l of ord.lines) {
        next[l.id] = {
          qty: 0,
          condition: 'Good - Restock',
          reason: 'Customer Return',
        };
      }
    }
    setLineInputs(next);
  };

  const handleSave = () => {
    if (!selectedOrder) {
      showToast('Select a fulfilled sales order.', 'error');
      return;
    }
    const lines = selectedOrder.lines
      .filter((l) => (lineInputs[l.id]?.qty ?? 0) > 0)
      .map((l) => ({
        productId: l.productId,
        warehouseId: l.warehouseId,
        returnedQty: lineInputs[l.id].qty,
        condition: lineInputs[l.id].condition,
        reason: lineInputs[l.id].reason || 'Customer Return',
      }));

    if (lines.length === 0) {
      showToast('Enter return quantity for at least one line item.', 'error');
      return;
    }

    const res = recordSalesReturn(
      state,
      { salesOrderId: selectedOrder.id, returnDate, notes, lines },
      user?.name ?? 'Demo User'
    );
    if (!res.ok) {
      showToast(res.error || 'Could not process sales return.', 'error');
      return;
    }
    setAppState(res.state);
    showToast(res.message || 'Sales return processed.', 'success');
    setModalOpen(false);
  };

  const columns: TableColumn<SalesReturn>[] = [
    {
      key: 'num',
      header: 'Return #',
      render: (r) => <span className="font-mono font-semibold text-xs">{r.returnNumber}</span>,
    },
    {
      key: 'so',
      header: 'Sales Order',
      render: (r) => (
        <span className="font-mono text-xs">
          {state.salesOrders.find((o) => o.id === r.salesOrderId)?.orderNumber ?? r.salesOrderId}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <span className="text-xs font-medium">
          {state.customers.find((c) => c.id === r.customerId)?.companyName ?? 'Customer'}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Return Date',
      render: (r) => <span className="text-xs text-[#64748B]">{formatDate(r.returnDate)}</span>,
    },
    {
      key: 'items',
      header: 'Inspection Outcome',
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          {r.lines.map((l, idx) => {
            const p = state.products.find((prod) => prod.id === l.productId);
            return (
              <div key={idx}>
                {p?.sku}: {l.returnedQty} ({l.condition})
              </div>
            );
          })}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge label={r.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Sales Returns</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Inspect returned goods and either restock to sellable inventory or isolate as damaged
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              if (returnableOrders.length === 0) {
                showToast('Dispatch a sales order before processing a sales return.', 'warning');
                return;
              }
              initOrderLines('');
              setReturnDate(todayIsoDate());
              setNotes('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Process Sales Return
          </button>
        ) : (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
            View Only
          </span>
        )}
      </div>

      <DataTable
        data={state.salesReturns}
        columns={columns}
        rowKey={(r) => r.id}
        emptyTitle="No sales returns recorded"
        emptyDescription="When a customer returns fulfilled items, process the return and inspection here."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Process Sales Return & Inspection"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E2E8F0] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md"
            >
              Complete Return Inspection
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                Original Sales Order
              </label>
              <AppSelect
                value={selectedOrderId}
                onChange={initOrderLines}
                size="sm"
                placeholder="Select sales order"
                options={returnableOrders.map((o) => {
                  const cust = state.customers.find((c) => c.id === o.customerId);
                  return {
                    value: o.id,
                    label: `${o.orderNumber} — ${cust?.companyName ?? 'Customer'}`,
                  };
                })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Return Date</label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          {selectedOrder && (
            <div className="space-y-2.5">
              {selectedOrder.lines.map((l) => {
                const prod = state.products.find((p) => p.id === l.productId);
                const stateVal = lineInputs[l.id] ?? {
                  qty: 0,
                  condition: 'Good - Restock' as const,
                  reason: 'Customer Return',
                };
                return (
                  <div
                    key={l.id}
                    className="p-3 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center text-xs"
                  >
                    <div className="sm:col-span-4">
                      <p className="font-semibold text-[#1E293B]">{prod?.name}</p>
                      <p className="text-[11px] font-mono text-[#64748B]">
                        Dispatched: {l.dispatchedQty}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0"
                        max={l.dispatchedQty}
                        value={stateVal.qty}
                        onChange={(e) =>
                          setLineInputs((prev) => ({
                            ...prev,
                            [l.id]: {
                              ...stateVal,
                              qty: Math.max(
                                0,
                                Math.min(l.dispatchedQty, Number(e.target.value) || 0)
                              ),
                            },
                          }))
                        }
                        className="w-full px-2 py-1.5 text-right font-mono bg-white border border-[#E2E8F0] rounded"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={stateVal.condition}
                        onChange={(e) =>
                          setLineInputs((prev) => ({
                            ...prev,
                            [l.id]: {
                              ...stateVal,
                              condition: e.target.value as 'Good - Restock' | 'Damaged',
                            },
                          }))
                        }
                        className="w-full px-2 py-1.5 bg-white border border-[#E2E8F0] rounded"
                      >
                        <option value="Good - Restock">Good - Restock</option>
                        <option value="Damaged">Damaged (Quarantine)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={stateVal.reason}
                        onChange={(e) =>
                          setLineInputs((prev) => ({
                            ...prev,
                            [l.id]: { ...stateVal, reason: e.target.value },
                          }))
                        }
                        placeholder="Return reason"
                        className="w-full px-2 py-1.5 bg-white border border-[#E2E8F0] rounded"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">
              Inspection Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
