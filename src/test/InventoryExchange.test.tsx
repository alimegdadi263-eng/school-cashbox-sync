import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import InventoryExchange from "@/components/InventoryExchange";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), directorate: false, missingTables: false, latest: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from(table: string) {
      const response = {
        error: table === "inventory_members" && mocks.missingTables ? { code: "PGRST205" } : null,
        data: table === "inventory_members"
          ? (mocks.directorate ? { school_code: null, directorate_code: "D1" } : { school_code: "S1", directorate_code: null })
          : table === "inventory_schools" ? [{ code: "S1", name: "مدرسة التجربة" }] : [],
      };
      const chain = {
        select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
        maybeSingle: () => Promise.resolve(table === "inventory_reports" ? { error: null, data: mocks.latest } : response),
        then: (next: (value: unknown) => unknown) => Promise.resolve(response).then(next),
      };
      return chain;
    },
  },
}));

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ error: null });
  mocks.directorate = false;
  mocks.missingTables = false;
  mocks.latest = null;
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("queues a school report offline and retries from the same saved request upon reconnection", async () => {
  let online = false;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  const line = { category: "furniture", name: "Desk", balance: 4, existing: 3, shortage: 1, surplus: 0, disposal: 0 };
  render(<InventoryExchange userId="test-school" collectInventory={async () => [line]} />);
  fireEvent.click(await screen.findByRole("button", { name: "إرسال الجرد للمديرية" }));
  await screen.findByText("حُفظ التقرير على هذا الجهاز بانتظار عودة الاتصال.");
  expect(mocks.rpc).not.toHaveBeenCalled();
  const stored = JSON.parse(localStorage.getItem("inventory-exchange-outbox/test-school/S1")!);
  expect(stored.report_items).toEqual([line]);
  online = true;
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("send_inventory_report", stored));
  await screen.findByText("تم إرسال التقرير.");
  expect(localStorage.getItem("inventory-exchange-outbox/test-school/S1")).toBeNull();
});

it("allows the directorate to send an update request to the chosen school", async () => {
  mocks.directorate = true;
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  render(<InventoryExchange userId="test-directorate" directorate />);
  fireEvent.click(await screen.findByRole("button", { name: "المراسلات" }));
  fireEvent.change(await screen.findByLabelText("نص التقرير"), { target: { value: "يرجى تحديث الجرد" } });
  fireEvent.click(screen.getByRole("button", { name: "إرسال التقرير" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("send_inventory_report", expect.objectContaining({
    target_school: "S1", report_kind: "request", report_note: "يرجى تحديث الجرد", report_items: [],
  })));
});


it("sends a saved school register as a separate archived report", async () => {
  const item = { category: "furniture", name: "مقعد", balance: 8, existing: 8, shortage: 0, surplus: 0, disposal: 0 };
  render(<InventoryExchange userId="test-school" collectSavedRegisters={async () => [
    { key: "furniture/1", label: "الأثاث المدرسي · 1/12/2026", items: [item] },
  ]} />);
  fireEvent.click(await screen.findByRole("button", { name: "إرسال سجل جرد محفوظ" }));
  const send = await screen.findByRole("button", { name: "إرسال السجل للمديرية" });
  fireEvent.click(send);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("send_inventory_report", expect.objectContaining({
    target_school: "S1", report_kind: "school_register", report_note: "الأثاث المدرسي · 1/12/2026", report_items: [item],
  })));
});

it("lets the records staff read school reports without showing write actions", async () => {
  render(<InventoryExchange directorate staffDuty="records" userId="test-records" />);
  await screen.findByRole("heading", { name: "مدرسة التجربة" });
  fireEvent.click(screen.getByRole("button", { name: "المراسلات" }));
  expect(screen.queryByRole("button", { name: "رسالة جديدة" })).toBeNull();
  expect(screen.queryByRole("button", { name: "طلب تحديث جرد" })).toBeNull();
});

it("shows the school-system categories directly for records staff", async () => {
  mocks.latest = {
    id: "records", kind: "inventory", parent_id: null, note: "", created_at: "2026-12-01T10:00:00Z",
    items: [
      { category: "sports", name: "كرة تدريب", existing: 2 },
      { category: "computers", name: "حاسوب المختبر", existing: 1 },
    ],
  };
  render(<InventoryExchange directorate staffDuty="records" userId="records" />);
  await screen.findByText("حاسوب المختبر");
  fireEvent.click(screen.getByRole("button", { name: "المواد الرياضية (1)" }));
  expect(screen.getByText("كرة تدريب")).toBeInTheDocument();
  expect(screen.queryByText("حاسوب المختبر")).toBeNull();
  expect(screen.getByRole("button", { name: "المواد المهنية (0)" })).toBeInTheDocument();
});

it("identifies missing Supabase inventory tables as a setup issue", async () => {
  mocks.missingTables = true;
  render(<InventoryExchange userId="test-school" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("خدمة الجرد غير مهيّأة على Supabase");
});
it("allows a school to send a message without an inventory report", async () => {
  render(<InventoryExchange userId="test-school" />);
  fireEvent.click(await screen.findByRole("button", { name: "رسالة جديدة" }));
  fireEvent.change(screen.getByLabelText("نص الرسالة"), { target: { value: "تم استلام الملاحظة" } });
  fireEvent.click(screen.getByRole("button", { name: "إرسال الرسالة" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("send_inventory_report", expect.objectContaining({
    target_school: "S1", report_kind: "school_message", report_note: "تم استلام الملاحظة", report_items: [],
  })));
});
it("prints a directorate report with the ministry header and school name", async () => {
  mocks.directorate = true;
  mocks.latest = {
    id: "inventory-1", kind: "inventory", note: "تجربة الجرد", parent_id: null, created_at: "2026-12-01T10:00:00Z",
    items: [
      ...Array.from({ length: 10 }, (_, index) => ({
        category: "furniture", name: index === 0 ? "كرسي" : "قطعة " + (index + 1),
        balance: 3, existing: 3, shortage: 0, surplus: 0, disposal: index === 0 ? 1 : 0,
        unitPrice: 1965, totalPrice: 5895,
      })),
      { category: "computers", name: "جهاز حاسوب", balance: 2, existing: 1, shortage: 1, surplus: 0, disposal: 0 },
    ],
  };
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  render(<InventoryExchange userId="test-directorate" directorate />);
  fireEvent.click(await screen.findByRole("button", { name: "طباعة تقرير مروّس" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  const report = document.getElementById("directorate-print");
  expect(report).toHaveTextContent("وزارة التربية والتعليم وتنمية الموارد البشرية");
  expect(report).toHaveTextContent("مديرية تربية لواءي الطيبة والوسطية");
  expect(report).toHaveTextContent("مدرسة التجربة");
  expect(report).toHaveTextContent("كرسي");
  const tables = within(report!).getAllByRole("table", { hidden: true });
  expect(tables).toHaveLength(3);
  const headers = (table: HTMLElement) => Array.from(table.querySelectorAll("th"), (th) => th.textContent);
  expect(headers(tables[0])).toEqual(["رقم السجل", "اللوازم", "الرصيد الفعلي", "الموجود", "النقص", "الزيادة", "ملاحظات"]);
  expect(tables[0].querySelectorAll("tbody tr")).toHaveLength(9);
  expect(tables[0]).toHaveTextContent("كمية الإتلاف: 1");
  expect(tables[1].querySelector("tbody tr td")).toHaveTextContent("10");
  expect(tables[2].querySelector("tbody tr td")).toHaveTextContent("1");
  expect(report).not.toHaveTextContent(/السعر|1965|5895/);
  await act(async () => { window.dispatchEvent(new Event("afterprint")); });
  expect(document.getElementById("directorate-print")).toBeNull();
});
it("searches the school directory and filters inventory without affecting the printable report", async () => {
  mocks.directorate = true;
  mocks.latest = {
    id: "report-2", kind: "inventory", note: "", parent_id: null, created_at: "2026-12-01T10:00:00Z",
    items: [
      { category: "furniture", name: "مكتب خشبي", balance: 4, existing: 3, shortage: 1, surplus: 0, disposal: 0 },
      { category: "computers", name: "جهاز حاسوب", balance: 2, existing: 2, shortage: 0, surplus: 0, disposal: 0 },
    ],
  };
  render(<InventoryExchange userId="test-directorate" directorate />);
  const directory = await screen.findByRole("textbox", { name: "ابحث عن مدرسة" });
  fireEvent.change(directory, { target: { value: "ZZZ" } });
  expect(screen.getByText("لم تُطابق أي مدرسة البحث.")).toBeInTheDocument();
  fireEvent.change(directory, { target: { value: "S1" } });
  expect(screen.getByRole("button", { name: /مدرسة التجربة/ })).toHaveAttribute("aria-pressed", "true");
  await screen.findByText("مكتب خشبي");
  fireEvent.change(screen.getByLabelText("تصنيف الأصناف"), { target: { value: "computers" } });
  expect(screen.queryByText("مكتب خشبي")).not.toBeInTheDocument();
  expect(screen.getByText("جهاز حاسوب")).toBeInTheDocument();
  vi.spyOn(window, "print").mockImplementation(() => undefined);
  fireEvent.click(screen.getByRole("button", { name: "طباعة تقرير مروّس" }));
  expect(document.getElementById("directorate-print")).toHaveTextContent("مكتب خشبي");
  expect(document.getElementById("directorate-print")).toHaveTextContent("جهاز حاسوب");
});