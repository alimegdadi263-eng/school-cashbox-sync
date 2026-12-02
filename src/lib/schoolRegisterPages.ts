import { supabase } from "@/integrations/supabase/client";

export type RegisterPage = {
  category: string; page: number; name: string; unit: string; balance: number; existing: number;
};
type Submission = { p_id: string; p_snapshot: boolean; p_entries: RegisterPage[] };
const prefix = (userId: string) => "inventory-exchange-register/" + userId + "/";
const flushing = new Map<string, Promise<void>>();

export function enqueueRegisterPages(userId: string, entries: RegisterPage[], snapshot: boolean) {
  const id = crypto.randomUUID();
  const payload: Submission = { p_id: id, p_snapshot: snapshot, p_entries: entries };
  localStorage.setItem(prefix(userId) + id, JSON.stringify(payload));
  return id;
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
    for (const key of Object.keys(localStorage).filter((entry) => entry.startsWith(prefix(userId)))) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const payload: Submission = JSON.parse(raw);
        const { error } = await supabase.rpc("submit_school_register_pages", payload);
        if (!error && localStorage.getItem(key) === raw) localStorage.removeItem(key);
      } catch {
        // Keep the original request for retry.
      }
    }
  }).finally(() => flushing.delete(userId));
  flushing.set(userId, task);
  return task;
}
