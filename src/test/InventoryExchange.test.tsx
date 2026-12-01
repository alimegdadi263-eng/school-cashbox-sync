import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  fireEvent.change(await screen.findByLabelText("نص التقرير"), { target: { value: "يرجى تحديث الجرد" } });
  fireEvent.click(screen.getByRole("button", { name: "إرسال التقرير" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("send_inventory_report", expect.objectContaining({
    target_school: "S1", report_kind: "request", report_note: "يرجى تحديث الجرد", report_items: [],
  })));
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
    items: [{ category: "furniture", name: "كرسي", balance: 3, existing: 3, shortage: 0, surplus: 0, disposal: 0 }],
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
  await act(async () => { window.dispatchEvent(new Event("afterprint")); });
  expect(document.getElementById("directorate-print")).toBeNull();
});