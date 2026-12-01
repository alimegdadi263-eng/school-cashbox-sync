import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useCloudBackup } from "./useCloudBackup";

const api = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: api }));

const uid = "00000000-0000-0000-0000-000000000001";
const key = "school-finance-data-" + uid + "-يونيو-2026";
const revision = "2026-12-01T18:00:00.123456Z";
const ledger = { transactions: [{ id: "verified-transaction" }] };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(key, JSON.stringify(ledger));
  api.from.mockReset();
});

it("does not reupload an unchanged finance record when backup is requested", async () => {
  const update = vi.fn();
  const insert = vi.fn();
  api.from.mockReturnValue({
    select: () => ({ eq: async () => ({ data: [{ data_key: key, value: ledger, updated_at: revision }] }) }),
    update, insert,
  });
  const { result } = renderHook(() => useCloudBackup(uid));
  await waitFor(() => expect(result.current.status).toBe("saved"));
  await act(async () => {
    localStorage.setItem(key, JSON.stringify(ledger));
    await result.current.backupNow();
  });
  expect(update).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
});

it("keeps a local finance edit if a newer cloud revision prevents uploading it", async () => {
  const chain = {
    eq: vi.fn(),
    select: vi.fn(),
    maybeSingle: async () => ({ data: null, error: null }),
  };
  chain.eq.mockReturnValue(chain);
  chain.select.mockReturnValue(chain);
  const update = vi.fn().mockReturnValue(chain);
  api.from.mockReturnValue({
    select: () => ({ eq: async () => ({ data: [{ data_key: key, value: ledger, updated_at: revision }] }) }),
    update,
  });
  const { result } = renderHook(() => useCloudBackup(uid));
  await waitFor(() => expect(result.current.status).toBe("saved"));
  const localEdit = { transactions: [{ id: "local-edit" }] };
  await act(async () => {
    localStorage.setItem(key, JSON.stringify(localEdit));
    await result.current.backupNow();
  });
  expect(update).toHaveBeenCalledWith({ value: localEdit });
  expect(chain.eq).toHaveBeenCalledWith("updated_at", revision);
  expect(result.current.status).toBe("error");
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(localEdit);
});
