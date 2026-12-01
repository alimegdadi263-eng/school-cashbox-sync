import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import {
  FinanceState,
  Transaction,
  OpeningBalance,
  ACCOUNT_COLUMNS,
  AccountColumnId,
  ColumnAmount,
} from "@/types/finance";
import { useAuth } from "@/hooks/useAuth";
import { getFinanceMonthNames, getFinancePeriod } from "@/lib/financePeriod";

interface FinanceContextType {
  state: FinanceState;
  periodLoading: boolean;
  openPeriod: (period: string) => Promise<void>;
  addTransaction: (tx: Transaction) => void;
  updateTransaction: (tx: Transaction) => void;
  deleteTransaction: (id: string) => void;
  setOpeningBalances: (balances: OpeningBalance[]) => void;
  updateSettings: (settings: { schoolName: string; directorateName: string; directorName: string; member1Name: string; member2Name: string; month: string; year: string }) => void;
  getColumnBalance: (colId: AccountColumnId) => { debit: number; credit: number; net: number };
  getTotalBalance: () => { debit: number; credit: number; net: number };
}

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);

const STORAGE_KEY_PREFIX = "school-finance-data";
const LAST_PERIOD_KEY = "school-finance-last-period";

function getLastPeriod(userId: string): { month: string; year: string } | null {
  try {
    const saved = localStorage.getItem(`${LAST_PERIOD_KEY}-${userId}`);
    if (saved) return JSON.parse(saved);
  } catch {}
  return null;
}

function saveLastPeriod(userId: string, month: string, year: string) {
  localStorage.setItem(`${LAST_PERIOD_KEY}-${userId}`, JSON.stringify({ month, year }));
}

function getPeriodForUser(userId: string): { month: string; year: string } {
  const lastPeriod = getLastPeriod(userId);
  return {
    month: lastPeriod?.month || defaultState.currentMonth,
    year: lastPeriod?.year || defaultState.currentYear,
  };
}

const defaultState: FinanceState = {
  schoolName: "المدرسة",
  directorateName: "",
  directorName: "",
  member1Name: "",
  member2Name: "",
  transactions: [],
  openingBalances: ACCOUNT_COLUMNS.map((col) => ({
    column: col.id,
    debit: 0,
    credit: 0,
  })),
  currentMonth: new Date().toLocaleString("ar", { month: "long" }),
  currentYear: new Date().getFullYear().toString(),
};

function getElectronLan() {
  return (window as any)?.electronAPI?.lan;
}

function getStorageKey(userId: string, month: string, year: string): string {
  return `${STORAGE_KEY_PREFIX}-${userId}-${month}-${year}`;
}

function loadState(userId: string, month?: string, year?: string): FinanceState {
  // Try loading with month/year key first
  if (month && year) {
    try {
      const saved = localStorage.getItem(getStorageKey(userId, month, year));
      if (saved) return JSON.parse(saved);
    } catch {}
  }
  // Fallback: try old key (migrate existing data)
  try {
    const oldKey = `${STORAGE_KEY_PREFIX}-${userId}`;
    const saved = localStorage.getItem(oldKey);
    if (saved) {
      const parsed = JSON.parse(saved) as FinanceState;
      // Save under new month-specific key and keep old data
      if (parsed.currentMonth && parsed.currentYear) {
        const newKey = getStorageKey(userId, parsed.currentMonth, parsed.currentYear);
        localStorage.setItem(newKey, JSON.stringify(parsed));
      }
      return parsed;
    }
  } catch {}
  return defaultState;
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const { user, loading, backupStatus } = useAuth();
  const userId = user?.id || "anonymous";
  const [state, setState] = useState<FinanceState>(() => {
    const { month, year } = getPeriodForUser(userId);
    return loadState(userId, month, year);
  });
  const syncTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestStateRef = useRef(state);
  const [hydratedUser, setHydratedUser] = useState<string | null>(null);
  const isHydrated = !!user?.id && hydratedUser === user.id;
  const emptyOpenedPeriod = useRef<FinanceState | null>(null);
  const [switchingPeriod, setSwitchingPeriod] = useState(false);
  const periodRequest = useRef(0);
  const restoringBackup = backupStatus === "restoring";
  const periodLoading = loading || !isHydrated || switchingPeriod || restoringBackup;

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  // Check if in LAN network mode
  const isLanMode = useCallback(async () => {
    const lan = getElectronLan();
    if (!lan) return false;
    try {
      const result = await lan.isConnected();
      return result?.connected === true;
    } catch {
      return false;
    }
  }, []);

  // Load from LAN server
  const loadFromLan = useCallback(async (uid: string, month: string, year: string, requireResponse = false) => {
    const lan = getElectronLan();
    if (!lan) return null;
    try {
      const result = await lan.getData(getStorageKey(uid, month, year));
      if (result?.success && result.data) {
        return result.data as FinanceState;
      }
      if (requireResponse && !result?.success) throw new Error("Unable to read the LAN finance record");
    } catch (err) {
      if (requireResponse) throw err;
      console.error('LAN load error:', err);
    }
    return null;
  }, []);

  // Save to LAN server
  const saveToLan = useCallback(async (uid: string, data: FinanceState) => {
    const lan = getElectronLan();
    if (!lan) return;
    try {
      await lan.setData(getStorageKey(uid, data.currentMonth, data.currentYear), data);
    } catch (err) {
      console.error('LAN save error:', err);
    }
  }, []);

  // Reload state when user changes or month/year changes
  useEffect(() => {
    periodRequest.current++;
    setSwitchingPeriod(false);
    if (loading || restoringBackup) {
      setHydratedUser(null);
      return;
    }

    if (!user?.id) {
      setHydratedUser(null);
      setState(defaultState);
      return;
    }

    const uid = user.id;
    const { month, year } = getPeriodForUser(uid);
    let cancelled = false;

    setHydratedUser(null);

    (async () => {
      let nextState: FinanceState | null = null;

      if (await isLanMode()) {
        nextState = await loadFromLan(uid, month, year);
      }

      if (!nextState) {
        nextState = loadState(uid, month, year);
      }

      if (!cancelled) {
        setState(nextState);
        setHydratedUser(uid);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id, loading, restoringBackup, isLanMode, loadFromLan]);

  // Save to localStorage + LAN whenever state changes
  useEffect(() => {
    if (loading || restoringBackup || !user?.id || !isHydrated) return;

    saveLastPeriod(user.id, state.currentMonth, state.currentYear);
    if (emptyOpenedPeriod.current === state) return;

    const key = getStorageKey(user.id, state.currentMonth, state.currentYear);
    localStorage.setItem(key, JSON.stringify(state));

    // Also save to LAN if connected
    (async () => {
      if (await isLanMode()) {
        await saveToLan(user.id, state);
      }
    })();
  }, [state, user?.id, loading, restoringBackup, isHydrated, isLanMode, saveToLan]);

  // Periodic sync: clients pull from server, server pulls from LAN DB (for client changes)
  useEffect(() => {
    const lan = getElectronLan();
    if (!lan || loading || !user?.id || !isHydrated) return;

    syncTimerRef.current = setInterval(async () => {
      try {
        const connResult = await lan.isConnected();
        if (!connResult?.connected) return;

        // Both server and client modes should sync from LAN storage
        const currentState = latestStateRef.current;
        const lanData = await loadFromLan(user.id, currentState.currentMonth, currentState.currentYear);
        if (lanData && latestStateRef.current === currentState) {
          const currentStr = JSON.stringify(currentState);
          const lanStr = JSON.stringify(lanData);
          if (currentStr !== lanStr) {
            setState((previous) => previous === currentState ? lanData : previous);
          }
        }
      } catch {}
    }, 5000);

    return () => {
      if (syncTimerRef.current) {
        clearInterval(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [user?.id, loading, isHydrated, loadFromLan]);

  const openPeriod = async (period: string) => {
    const months = getFinanceMonthNames(period);
    const current = latestStateRef.current;
    if (!user?.id || periodLoading || !months.length || getFinancePeriod(current.currentMonth, current.currentYear) === period) return;
    const request = ++periodRequest.current;
    const uid = user.id;
    const year = period.slice(0, 4);
    setSwitchingPeriod(true);
    try {
      const lan = await isLanMode();
      let target: FinanceState | null = null;
      for (const month of months) {
        const shared = lan ? await loadFromLan(uid, month, year, true) : null;
        const saved = shared ? null : localStorage.getItem(getStorageKey(uid, month, year));
        if (shared || saved) {
          const stored = shared ?? JSON.parse(saved!);
          if (!Array.isArray(stored.transactions) || !Array.isArray(stored.openingBalances)) {
            throw new Error("Invalid saved finance record");
          }
          target = { ...stored, currentMonth: month, currentYear: year };
          break;
        }
      }
      if (!target) {
        const legacy = localStorage.getItem(`${STORAGE_KEY_PREFIX}-${uid}`);
        if (legacy) {
          const stored: FinanceState = JSON.parse(legacy);
          if (getFinancePeriod(stored.currentMonth, stored.currentYear) === period &&
            Array.isArray(stored.transactions) && Array.isArray(stored.openingBalances)) target = stored;
        }
      }
      if (periodRequest.current !== request) return;
      const next = target ?? {
        ...defaultState,
        schoolName: current.schoolName,
        directorateName: current.directorateName,
        directorName: current.directorName,
        member1Name: current.member1Name,
        member2Name: current.member2Name,
        currentMonth: months[0],
        currentYear: year,
      };
      emptyOpenedPeriod.current = target ? null : next;
      setState(next);
    } finally {
      if (periodRequest.current === request) setSwitchingPeriod(false);
    }
  };

  const addTransaction = useCallback((tx: Transaction) => {
    setState((s) => ({ ...s, transactions: [...s.transactions, tx] }));
  }, []);

  const updateTransaction = useCallback((tx: Transaction) => {
    setState((s) => ({
      ...s,
      transactions: s.transactions.map((t) => (t.id === tx.id ? tx : t)),
    }));
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      transactions: s.transactions.filter((t) => t.id !== id),
    }));
  }, []);

  const setOpeningBalances = useCallback((balances: OpeningBalance[]) => {
    setState((s) => ({ ...s, openingBalances: balances }));
  }, []);

  const updateSettings = useCallback((settings: { schoolName: string; directorateName: string; directorName: string; member1Name: string; member2Name: string; month: string; year: string }) => {
    setState((s) => {
      // If month or year changed, save current state first, then load new month's data
      if (s.currentMonth !== settings.month || s.currentYear !== settings.year) {
        // Save current month before switching
        const currentKey = getStorageKey(userId, s.currentMonth, s.currentYear);
        localStorage.setItem(currentKey, JSON.stringify(s));
        
        // Load the target month's data
        const targetKey = getStorageKey(userId, settings.month, settings.year);
        try {
          const saved = localStorage.getItem(targetKey);
          if (saved) {
            const parsed = JSON.parse(saved) as FinanceState;
            return {
              ...parsed,
              schoolName: settings.schoolName,
              directorateName: settings.directorateName,
              directorName: settings.directorName,
              member1Name: settings.member1Name,
              member2Name: settings.member2Name,
              currentMonth: settings.month,
              currentYear: settings.year,
            };
          }
        } catch {}
        
        // No data for target month - start fresh but keep settings
        return {
          ...defaultState,
          schoolName: settings.schoolName,
          directorateName: settings.directorateName,
          directorName: settings.directorName,
          member1Name: settings.member1Name,
          member2Name: settings.member2Name,
          currentMonth: settings.month,
          currentYear: settings.year,
        };
      }
      
      return {
        ...s,
        schoolName: settings.schoolName,
        directorateName: settings.directorateName,
        directorName: settings.directorName,
        member1Name: settings.member1Name,
        member2Name: settings.member2Name,
      };
    });
  }, [userId]);

  const getColumnBalance = useCallback(
    (colId: AccountColumnId) => {
      const opening = state.openingBalances.find((b) => b.column === colId);
      let debit = opening?.debit || 0;
      let credit = opening?.credit || 0;
      state.transactions
        .filter((t) => t.status === "active")
        .forEach((t) => {
          debit += t.amounts[colId]?.debit || 0;
          credit += t.amounts[colId]?.credit || 0;
        });
      return { debit, credit, net: debit - credit };
    },
    [state]
  );

  const getTotalBalance = useCallback(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    ACCOUNT_COLUMNS.forEach((col) => {
      const b = getColumnBalance(col.id);
      totalDebit += b.debit;
      totalCredit += b.credit;
    });
    return { debit: totalDebit, credit: totalCredit, net: totalDebit - totalCredit };
  }, [getColumnBalance]);

  return (
    <FinanceContext.Provider
      value={{
        state, addTransaction, updateTransaction, deleteTransaction,
        setOpeningBalances, updateSettings, getColumnBalance, getTotalBalance, periodLoading, openPeriod,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error("useFinance must be used within FinanceProvider");
  return ctx;
}
