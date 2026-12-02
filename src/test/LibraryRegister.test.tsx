import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import LibraryRegister, { DirectorateLibrary } from "@/components/LibraryRegister";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), save: vi.fn() }));
vi.mock("@/hooks/useLanStorage", () => ({
  useLanSync: () => {},
  lanLoad: async () => [],
  lanSave: mocks.save,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { school_code: "S1" } }) }) }) }),
  },
}));

it("saves library prices locally and omits them when sending the register", async () => {
  mocks.rpc.mockResolvedValue({ error: null });
  render(<LibraryRegister schoolName="مدرسة الاختبار" userId="school-1" />);
  const add = await screen.findByRole("button", { name: "إضافة كتاب" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText("الكتاب"), { target: { value: "كتاب العلوم" } });
  fireEvent.change(screen.getByLabelText(/ثمن النسخة.*دينار/), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "حفظ القيد" }));
  await screen.findByText("كتاب العلوم");
  expect(mocks.save).toHaveBeenCalledWith("school_library_register_school-1", [
    expect.objectContaining({ title: "كتاب العلوم", dinars: "12" }),
  ]);
  fireEvent.click(screen.getByRole("button", { name: "إرسال سجل المكتبة للمديرية" }));
  await screen.findByText("تم إرسال سجل المكتبة إلى المديرية.");
  const [, payload] = mocks.rpc.mock.lastCall!;
  expect(payload.p_entries[0]).toMatchObject({ title: "كتاب العلوم" });
  expect(payload.p_entries[0]).not.toHaveProperty("dinars");
  expect(payload.p_entries[0]).not.toHaveProperty("fils");
});

it("prints two matching table parts without school prices in the directorate view", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  mocks.rpc.mockResolvedValue({ error: null, data: [{
    created_at: "2026-12-02T10:00:00Z",
    items: [{ serial: 1, title: "كتاب الاختبار", author: "المؤلف", classification: "510", dinars: "999" }],
  }] });
  render(<DirectorateLibrary school="S1" schoolName="مدرسة الاختبار" />);
  await screen.findByText("كتاب الاختبار");
  fireEvent.click(screen.getByRole("button", { name: "طباعة سجل المكتبة" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  const report = document.getElementById("directorate-print")!;
  expect(within(report).getAllByRole("table", { hidden: true })).toHaveLength(2);
  expect(report).toHaveTextContent("510");
  expect(report).not.toHaveTextContent(/ثمن النسخة|999/);
  await act(async () => { window.dispatchEvent(new Event("afterprint")); });
  print.mockRestore();
});
