import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FinanceProvider, useFinance } from "./FinanceContext";
import CashBook from "@/pages/CashBook";
import MonthlySummary from "@/pages/MonthlySummary";
import { createEmptyAmounts, type FinanceState } from "@/types/finance";

const authState = {
  user: null as { id: string } | null,
  loading: true,
};

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => authState,
}));

vi.mock("@/components/AppLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

function FinanceProbe() {
  const { state } = useFinance();

  return (
    <div data-testid="finance-state">
      {`${state.schoolName}|${state.transactions.length}|${state.currentMonth}|${state.currentYear}`}
    </div>
  );
}

describe("FinanceProvider persistence", () => {
  beforeEach(() => {
    localStorage.clear();
    authState.user = null;
    authState.loading = true;
  });

  it("loads the authenticated user's saved month without overwriting it during auth initialization", async () => {
    const savedState: FinanceState = {
      schoolName: "مدرسة الاختبار",
      directorateName: "المديرية",
      directorName: "المدير",
      member1Name: "عضو 1",
      member2Name: "عضو 2",
      transactions: [
        {
          id: "tx-1",
          date: "2025-04-10",
          description: "حركة محفوظة",
          type: "receipt",
          status: "active",
          referenceNumber: "123",
          amounts: createEmptyAmounts(),
        },
      ],
      openingBalances: [],
      currentMonth: "نيسان",
      currentYear: "2025",
    };

    const storageKey = "school-finance-data-user-1-نيسان-2025";
    const periodKey = "school-finance-last-period-user-1";

    localStorage.setItem(storageKey, JSON.stringify(savedState));
    localStorage.setItem(periodKey, JSON.stringify({ month: "نيسان", year: "2025" }));

    const view = render(
      <FinanceProvider>
        <FinanceProbe />
      </FinanceProvider>
    );

    expect(localStorage.getItem(storageKey)).toBe(JSON.stringify(savedState));

    authState.user = { id: "user-1" };
    authState.loading = false;

    view.rerender(
      <FinanceProvider>
        <FinanceProbe />
      </FinanceProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("finance-state").textContent).toBe("مدرسة الاختبار|1|نيسان|2025");
    });

    expect(localStorage.getItem(storageKey)).toBe(JSON.stringify(savedState));
    expect(localStorage.getItem(periodKey)).toBe(JSON.stringify({ month: "نيسان", year: "2025" }));
  });
});
it("opens the saved finance record when the cash book changes months", async () => {
  localStorage.clear();
  authState.user = { id: "pilot-school" };
  authState.loading = false;
  const makeState = (month: string, date: string, description: string): FinanceState => ({
    schoolName: "مدرسة الاختبار", directorateName: "", directorName: "", member1Name: "", member2Name: "",
    currentMonth: month, currentYear: "2026", openingBalances: [],
    transactions: [{
      id: date, date, description, type: "receipt", status: "active", referenceNumber: date,
      amounts: createEmptyAmounts(),
    }],
  });
  const january = makeState("كانون الثاني", "2026-01-12", "حركة كانون الثاني");
  const february = makeState("فبراير", "2026-02-12", "حركة شباط");
  const januaryKey = "school-finance-data-pilot-school-كانون الثاني-2026";
  const februaryKey = "school-finance-data-pilot-school-فبراير-2026";
  localStorage.setItem(januaryKey, JSON.stringify(january));
  localStorage.setItem(februaryKey, JSON.stringify(february));
  localStorage.setItem("school-finance-last-period-pilot-school", JSON.stringify({ month: "كانون الثاني", year: "2026" }));

  render(<FinanceProvider><CashBook /></FinanceProvider>);
  await screen.findByText("حركة كانون الثاني");
  fireEvent.click(screen.getByRole("button", { name: "التالي" }));
  await screen.findByText("حركة شباط");
  expect(screen.queryByText("حركة كانون الثاني")).not.toBeInTheDocument();
  expect(screen.getByLabelText("الفترة المالية")).toHaveValue("2026-02");
  fireEvent.change(screen.getByLabelText("الفترة المالية"), { target: { value: "2026-01" } });
  await screen.findByText("حركة كانون الثاني");
  expect(localStorage.getItem(januaryKey)).toBe(JSON.stringify(january));
  expect(localStorage.getItem(februaryKey)).toBe(JSON.stringify(february));
  fireEvent.change(screen.getByLabelText("الفترة المالية"), { target: { value: "2026-03" } });
  await waitFor(() => expect(screen.getByLabelText("الفترة المالية")).toHaveValue("2026-03"));
  expect(localStorage.getItem("school-finance-data-pilot-school-آذار-2026")).toBeNull();
});
it("opens the matching finance record from the monthly summary picker", async () => {
  localStorage.clear();
  authState.user = { id: "summary-school" };
  authState.loading = false;
  const store = (month: string, name: string) => {
    localStorage.setItem("school-finance-data-summary-school-" + month + "-2026", JSON.stringify({
      schoolName: name, currentMonth: month, currentYear: "2026", transactions: [], openingBalances: [],
    }));
  };
  store("تشرين الثاني", "سجل تشرين الثاني");
  store("أكتوبر", "سجل تشرين الأول");
  localStorage.setItem("school-finance-last-period-summary-school", JSON.stringify({ month: "تشرين الثاني", year: "2026" }));
  render(<FinanceProvider><MonthlySummary /></FinanceProvider>);
  await screen.findByText("سجل تشرين الثاني - تشرين الثاني 2026");
  fireEvent.change(screen.getByLabelText("الفترة المالية للخلاصة"), { target: { value: "2026-10" } });
  await screen.findByText("سجل تشرين الأول - تشرين الأول 2026");
});
it("carries the previous closing balance across missing and empty months without rewriting stored ledgers", async () => {
  localStorage.clear();
  const id = "carryover-school";
  authState.user = { id };
  authState.loading = false;
  const amounts = createEmptyAmounts();
  amounts.bank.debit = 10;
  const base = {
    schoolName: "مدرسة الاختبار", directorateName: "", directorName: "", member1Name: "", member2Name: "",
    currentYear: "2026",
  };
  const save = (month: string, transactions: FinanceState["transactions"], openingBalances: FinanceState["openingBalances"]) => {
    const key = "school-finance-data-" + id + "-" + month + "-2026";
    const raw = JSON.stringify({ ...base, currentMonth: month, transactions, openingBalances });
    localStorage.setItem(key, raw);
    return { key, raw };
  };
  const june = save("حزيران", [{
    id: "June-1", date: "2026-06-18", description: "قبض", type: "receipt", status: "active",
    referenceNumber: "1", amounts,
  }], [{ column: "bank", debit: 100, credit: 0 }, { column: "sdi", debit: 0, credit: 5 }]);
  const august = save("أغسطس", [], []);
  const september = save("أيلول", [], [{ column: "bank", debit: 300, credit: 0 }]);
  localStorage.setItem("school-finance-last-period-" + id, JSON.stringify({ month: "حزيران", year: "2026" }));

  function CarryoverProbe() {
    const { state, openPeriod, periodLoading, carryoverSource } = useFinance();
    const bank = state.openingBalances.find((entry) => entry.column === "bank");
    const sdi = state.openingBalances.find((entry) => entry.column === "sdi");
    return <>
      <p data-testid="opening">{[state.currentMonth, bank?.debit, sdi?.credit, carryoverSource].join("|")}</p>
      {["07", "08", "09"].map((m) => <button key={m} disabled={periodLoading}
        onClick={() => void openPeriod("2026-" + m)}>{m}</button>)}
    </>;
  }

  render(<FinanceProvider><CarryoverProbe /></FinanceProvider>);
  const july = screen.getByRole("button", { name: "07" });
  await waitFor(() => expect(july).toBeEnabled());
  fireEvent.click(july);
  await waitFor(() => expect(screen.getByTestId("opening")).toHaveTextContent("تموز|110|5|2026-06"));
  fireEvent.click(screen.getByRole("button", { name: "08" }));
  await waitFor(() => expect(screen.getByTestId("opening")).toHaveTextContent("أغسطس|110|5|2026-06"));
  fireEvent.click(screen.getByRole("button", { name: "09" }));
  await waitFor(() => expect(screen.getByTestId("opening")).toHaveTextContent("أيلول|300||"));
  expect(localStorage.getItem("school-finance-data-" + id + "-تموز-2026")).toBeNull();
  for (const record of [june, august, september]) expect(localStorage.getItem(record.key)).toBe(record.raw);
});