import { supabase } from "@/integrations/supabase/client";
import type { SchoolStockMovement } from "@/lib/schoolRegisterFiles";

export type RegisterPage = {
  category: string; page: number; name: string; unit: string; balance: number; existing: number;
  movements?: Omit<SchoolStockMovement, "id">[];
};
type Submission = { p_id: string; p_snapshot: boolean; p_entries: RegisterPage[] };
type Deletion = { p_id: string; p_category: string; p_page: number };
const prefix = (userId: string) => "inventory-exchange-register/" + userId + "/";
let lastQueuedAt = 0;
function outboxKey(userId: string, id: string) {
  lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1);
  return prefix(userId) + "~" + lastQueuedAt + "/" + id;
}
const flushing = new Map<string, Promise<void>>();

export function enqueueRegisterPages(userId: string, entries: RegisterPage[], snapshot: boolean) {
  const id = crypto.randomUUID();
  const payload: Submission = { p_id: id, p_snapshot: snapshot, p_entries: entries };
  localStorage.setItem(outboxKey(userId, id), JSON.stringify(payload));
  return id;
}

export function enqueueRegisterDeletion(userId: string, category: string, page: number) {
  const id = crypto.randomUUID();
  const payload: Deletion = { p_id: id, p_category: category, p_page: page };
  localStorage.setItem(outboxKey(userId, id), JSON.stringify(payload));
}

export function hasPendingRegisterPages(userId: string) {
  return Object.keys(localStorage).some((key) => key.startsWith(prefix(userId)));
}

export function flushRegisterPages(userId: string) {
  const existing = flushing.get(userId);
  if (existing) return existing;
  if (!navigator.onLine) return Promise.resolve();
  const task = Promise.resolve().then(async () => {
    const session = await supabase.auth.getSession();
    if (session.data.session?.user.id !== userId) return;
    const keys = Object.keys(localStorage).filter((entry) => entry.startsWith(prefix(userId)));
    const offset = prefix(userId).length;
    keys.sort((a, b) => (Number(a.slice(offset + 1).split("/")[0]) || 0) - (Number(b.slice(offset + 1).split("/")[0]) || 0));
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const payload: Submission | Deletion = JSON.parse(raw);
        const { error } = "p_category" in payload
          ? await supabase.rpc("remove_school_source_register_page", payload)
          : await supabase.rpc("submit_school_register_pages", payload);
        if (error) break;
        if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
      } catch {
        // Retry in order so an earlier edit cannot overwrite a later deletion.
        break;
      }
    }
  }).finally(() => flushing.delete(userId));
  flushing.set(userId, task);
  return task;
}
