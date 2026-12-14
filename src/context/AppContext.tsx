import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authService, canAccessRoute } from '../services/authService';
import { STORAGE_KEY, storageService } from '../services/storageService';
import { InventoryAppState, RouteId, UserProfile } from '../types/inventory';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

export interface RouteContextPayload {
  editProductId?: string;
  duplicateProductId?: string;
  preselectedPoId?: string;
  preselectedWarehouseId?: string;
  selectedSalesOrderId?: string;
  editSalesOrderId?: string;
  highlightId?: string;
}

interface AppContextValue {
  user: UserProfile | null;
  state: InventoryAppState;
  activeRoute: RouteId;
  routeContext: RouteContextPayload;
  toasts: ToastMessage[];
  signIn: (email: string, password: string, rememberMe: boolean) => { ok: boolean; error?: string };
  signOut: () => void;
  updateCurrentUser: (patch: Partial<UserProfile>) => void;
  navigate: (route: RouteId, context?: RouteContextPayload) => void;
  updateState: (updater: (prev: InventoryAppState) => InventoryAppState) => void;
  setAppState: (next: InventoryAppState) => void;
  resetDemoData: () => void;
  showToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

interface ServerEnvelope {
  version: number;
  hasMutations: boolean;
  explicitReset?: boolean;
  updatedAt: string;
  state: InventoryAppState | null;
}

const hasOperationalData = (s: InventoryAppState): boolean =>
  s.products.length > 0 ||
  s.purchaseOrders.length > 0 ||
  s.salesOrders.length > 0 ||
  s.transfers.length > 0 ||
  s.grns.length > 0 ||
  s.inwards.length > 0 ||
  s.outwards.length > 0 ||
  s.adjustments.length > 0;

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => {
    return authService.getSession()?.user ?? null;
  });

  const [state, setState] = useState<InventoryAppState>(() => storageService.loadState());
  const [activeRoute, setActiveRoute] = useState<RouteId>('overview-dashboard');
  const [routeContext, setRouteContext] = useState<RouteContextPayload>({});
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pendingLocalSaveRef = useRef(false);
  const pendingForceResetRef = useRef(false);
  const isPushingRef = useRef(false);
  const queuedPushRef = useRef<{ state: InventoryAppState; force: boolean } | null>(null);
  const serverVersionRef = useRef<number>(0);
  const stateRef = useRef<InventoryAppState>(state);
  const lastSyncedRawRef = useRef<string | null>(
    typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  );
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const applyRemoteState = useCallback((nextState: InventoryAppState, nextVersion: number) => {
    if (pendingLocalSaveRef.current || isPushingRef.current || queuedPushRef.current) {
      return;
    }
    serverVersionRef.current = nextVersion;
    pendingLocalSaveRef.current = false;
    storageService.saveState(nextState);
    try {
      lastSyncedRawRef.current = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Ignore storage read errors
    }
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  const pushStateToServer = useCallback(
    async (
      nextState: InventoryAppState,
      opts: { hasMutations?: boolean; force?: boolean } = {}
    ) => {
      if (isPushingRef.current) {
        queuedPushRef.current = {
          state: nextState,
          force: Boolean(opts.force || queuedPushRef.current?.force),
        };
        return;
      }

      isPushingRef.current = true;
      let currentPayload: { state: InventoryAppState; hasMutations: boolean; force: boolean } | null =
        {
          state: nextState,
          hasMutations: opts.hasMutations ?? true,
          force: opts.force ?? false,
        };

      try {
        while (currentPayload) {
          const res = await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentPayload),
          });
          if (res.ok) {
            const data = (await res.json()) as { ok?: boolean; version?: number };
            if (data.ok && typeof data.version === 'number') {
              serverVersionRef.current = data.version;
            }
          }
          const queued = queuedPushRef.current;
          queuedPushRef.current = null;
          currentPayload = queued
            ? { state: queued.state, hasMutations: true, force: queued.force }
            : null;
        }
      } catch {
        // Ignore offline/network errors; localStorage still persists locally
      } finally {
        isPushingRef.current = false;
      }
    },
    []
  );

  const pullStateFromServer = useCallback(async () => {
    if (pendingLocalSaveRef.current || isPushingRef.current || queuedPushRef.current) {
      return;
    }
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return;
      const envelope = (await res.json()) as ServerEnvelope;

      if (pendingLocalSaveRef.current || isPushingRef.current || queuedPushRef.current) {
        return;
      }

      if (!envelope.state) {
        const current = stateRef.current;
        await pushStateToServer(current, { hasMutations: hasOperationalData(current) });
        return;
      }

      if (
        !envelope.explicitReset &&
        !envelope.hasMutations &&
        hasOperationalData(stateRef.current) &&
        !hasOperationalData(envelope.state)
      ) {
        await pushStateToServer(stateRef.current, { hasMutations: true });
        return;
      }

      if (envelope.version > serverVersionRef.current) {
        applyRemoteState(envelope.state, envelope.version);
      }
    } catch {
      // Ignore transient fetch errors
    }
  }, [applyRemoteState, pushStateToServer]);

  useEffect(() => {
    if (!pendingLocalSaveRef.current) return;
    pendingLocalSaveRef.current = false;
    const forceReset = pendingForceResetRef.current;
    pendingForceResetRef.current = false;

    storageService.saveState(state);
    try {
      lastSyncedRawRef.current = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Ignore storage read errors
    }
    try {
      syncChannelRef.current?.postMessage({ type: 'state-updated', updatedAt: Date.now() });
    } catch {
      // Ignore BroadcastChannel errors
    }
    void pushStateToServer(state, { hasMutations: true, force: forceReset });
  }, [state, pushStateToServer]);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'Inventory Manager') {
      document.title = 'Manager · AYKSA Inventory';
    } else if (user.role === 'Warehouse Staff') {
      document.title = 'Warehouse Staff · AYKSA Inventory';
    } else {
      document.title = 'AYKSA Inventory';
    }
  }, [user]);

  useEffect(() => {
    void pullStateFromServer();

    const syncFromStorage = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw && raw !== lastSyncedRawRef.current) {
          lastSyncedRawRef.current = raw;
          pendingLocalSaveRef.current = false;
          setState(storageService.loadState());
        }
      } catch {
        // Ignore storage read errors
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        syncFromStorage();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncFromStorage();
        void pullStateFromServer();
      }
    };

    const handleFocus = () => {
      syncFromStorage();
      void pullStateFromServer();
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('ayksa_inventory_sync_v1');
        channel.onmessage = () => {
          syncFromStorage();
          void pullStateFromServer();
        };
        syncChannelRef.current = channel;
      } catch {
        channel = null;
      }
    }

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource('/api/state/stream');
        eventSource.addEventListener('state', (evt) => {
          try {
            const payload = JSON.parse((evt as MessageEvent).data) as { version?: number };
            if (typeof payload.version === 'number' && payload.version > serverVersionRef.current) {
              void pullStateFromServer();
            }
          } catch {
            // Ignore malformed SSE payload
          }
        });
      } catch {
        eventSource = null;
      }
    }

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullStateFromServer();
      }
    }, 3000);

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (eventSource) {
        eventSource.close();
      }
      if (channel) {
        channel.close();
        if (syncChannelRef.current === channel) {
          syncChannelRef.current = null;
        }
      }
    };
  }, [pullStateFromServer]);

  const showToast = useCallback(
    (message: string, type: ToastMessage['type'] = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const signIn = useCallback(
    (email: string, password: string, rememberMe: boolean) => {
      const result = authService.signIn(email, password, rememberMe);
      if (result.success && result.session) {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw && raw !== lastSyncedRawRef.current) {
            lastSyncedRawRef.current = raw;
            pendingLocalSaveRef.current = false;
            setState(storageService.loadState());
          }
        } catch {
          // Ignore storage read errors
        }
        void pullStateFromServer();
        setUser(result.session.user);
        setActiveRoute('overview-dashboard');
        setRouteContext({});
        showToast(`Welcome back, ${result.session.user.name}.`, 'success');
        return { ok: true };
      }
      return { ok: false, error: result.error };
    },
    [pullStateFromServer, showToast]
  );

  const signOut = useCallback(() => {
    authService.signOut();
    setUser(null);
    setActiveRoute('overview-dashboard');
    setRouteContext({});
  }, []);

  const updateCurrentUser = useCallback(
    (patch: Partial<UserProfile>) => {
      const updated = authService.updateSessionUser(patch);
      if (updated) {
        setUser(updated.user);
        pendingLocalSaveRef.current = true;
        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === updated.user.id ? { ...u, ...patch } : u)),
        }));
      }
    },
    []
  );

  const navigate = useCallback(
    (route: RouteId, context: RouteContextPayload = {}) => {
      if (user && !canAccessRoute(user, route)) {
        showToast('Your role does not have access to this section.', 'warning');
        return;
      }
      setActiveRoute(route);
      setRouteContext(context);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [user, showToast]
  );

  const updateState = useCallback((updater: (prev: InventoryAppState) => InventoryAppState) => {
    pendingLocalSaveRef.current = true;
    setState((prev) => updater(prev));
  }, []);

  const setAppState = useCallback((next: InventoryAppState) => {
    pendingLocalSaveRef.current = true;
    setState(next);
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = storageService.resetDemoData();
    pendingLocalSaveRef.current = true;
    pendingForceResetRef.current = true;
    setState(fresh);
    setActiveRoute('overview-dashboard');
    setRouteContext({});
    showToast('Demo data restored to initial baseline.', 'info');
  }, [showToast]);

  return (
    <AppContext.Provider
      value={{
        user,
        state,
        activeRoute,
        routeContext,
        toasts,
        signIn,
        signOut,
        updateCurrentUser,
        navigate,
        updateState,
        setAppState,
        resetDemoData,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
