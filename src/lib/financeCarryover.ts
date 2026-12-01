import { getAccountMonthData } from "@/lib/monthlySummaryUtils";
import { getFinancePeriod } from "@/lib/financePeriod";
import { ACCOUNT_COLUMNS, type FinanceState } from "@/types/finance";

export function isEmptyFinanceRecord(state: FinanceState) {
  return state.transactions.length === 0 && state.openingBalances.every((balance) => !balance.debit && !balance.credit);
}

export function getFinanceCarryover(period: string, candidates: FinanceState[]) {
  const records = candidates
    .map((state) => ({ state, period: getFinancePeriod(state.currentMonth, state.currentYear) }))
    .filter((entry) => entry.period && entry.period < period && !isEmptyFinanceRecord(entry.state))
    .sort((a, b) => b.period.localeCompare(a.period));
  const source = records[0];
  if (!source) return undefined;
  const monthIndex = Number(source.period.slice(5)) - 1;
  const closingBalances = (state: FinanceState) => ACCOUNT_COLUMNS.map(({ id }) => {
    const closing = getAccountMonthData(state, id, monthIndex, source.period.slice(0, 4));
    return { column: id, debit: closing.endDebit, credit: closing.endCredit };
  });
  const balances = closingBalances(source.state);
  const closing = JSON.stringify(balances);
  if (records.some((entry) => entry.period === source.period &&
    JSON.stringify(closingBalances(entry.state)) !== closing)) return undefined;
  return { sourcePeriod: source.period, balances };
}
