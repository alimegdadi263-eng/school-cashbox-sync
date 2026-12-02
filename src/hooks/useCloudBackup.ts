import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { canBackUpTimetableKey } from "@/lib/timetableStorage";

/**
 * النسخ الاحتياطي السحابي التلقائي
 * ---------------------------------
 * الهدف: أن يبقى كل عمل المستخدم (المعلمون، الجداول، الطلبة، البيانات المالية...)
 * محفوظاً حتى بعد تسجيل الخروج أو تغيير الجهاز أو إعادة تثبيت البرنامج.
 *
 * الآلية:
 * 1. جميع بيانات البرمجية تُحفظ محلياً في localStorage (كما هو الحال سابقاً).
 * 2. عند تسجيل الدخول: تُجلب النسخة السحابية من جدول user_backups وتُدمج محلياً
 *    (الأحدث يفوز) ثم تُعاد تهيئة الصفحة مرة واحدة لتقرأ البيانات الجديدة.
 * 3. أثناء العمل: أي تغيير على localStorage يُرصد ويُرفع للسحابة بعد ثانيتين (debounce).
 * 4. عند تسجيل الخروج: تُرفع آخر نسخة قبل الخروج فعلياً.
 *
 * ملاحظة: لا تُرفع مفاتيح الجلسة أو كلمات المرور أو معرّف الجهاز.
 */

const SKIP_PREFIXES = ["sb-", "supabase.", "inventory-exchange-", "app_device_id", "ajyal_creds", "AJYAL_CREDS"];
const LOCAL_STAMP_PREFIX = "__cloud_stamp__";
const PUSH_DEBOUNCE_MS = 2000;

function shouldSync(key: string) {
  if (!key) return false;
  if (key.startsWith(LOCAL_STAMP_PREFIX)) return false;
  return !SKIP_PREFIXES.some((p) => key.toLowerCase().startsWith(p.toLowerCase()));
}

function isFinanceBackup(key: string) {
  return /^school-finance-(?:data|last-period)-/.test(key);
}

function ownsBackupKey(key: string, uid: string) {
  if (key.startsWith("school_library_register_")) return key === "school_library_register_" + uid;
  const financeOwner = /^school-finance-(?:data|last-period)-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:-|$)/i.exec(key)?.[1];
  return (!financeOwner || financeOwner.toLowerCase() === uid.toLowerCase()) && canBackUpTimetableKey(key, uid);
}

function localStamp(key: string): number {
  const raw = localStorage.getItem(LOCAL_STAMP_PREFIX + key);
  return raw ? Number(raw) || 0 : 0;
}

function setLocalStamp(key: string, ts: number) {
  try {
    localStorage.setItem(LOCAL_STAMP_PREFIX + key, String(ts));
  } catch {
    /* تجاهل */
  }
}

/** يرصد كل تعديل على localStorage ويستدعي callback */
function patchLocalStorage(onChange: (key: string) => void) {
  const proto = Storage.prototype as Storage & { __cloudPatched?: boolean };
  if (proto.__cloudPatched) return () => {};
  const originalSet = proto.setItem;
  const originalRemove = proto.removeItem;
  const originalGet = proto.getItem;
  proto.setItem = function (key: string, value: string) {
    const changed = originalGet.call(this, key) !== String(value);
    originalSet.call(this, key, value);
    if (changed && this === window.localStorage && shouldSync(key)) onChange(key);
  };
  proto.removeItem = function (key: string) {
    const existed = originalGet.call(this, key) !== null;
    originalRemove.call(this, key);
    if (existed && this === window.localStorage && shouldSync(key)) onChange(key);
  };
  proto.__cloudPatched = true;
  return () => {
    proto.setItem = originalSet;
    proto.removeItem = originalRemove;
    proto.__cloudPatched = false;
  };
}

export type CloudBackupStatus = "idle" | "restoring" | "saving" | "saved" | "error";

export function useCloudBackup(userId: string | null) {
  const [status, setStatus] = useState<CloudBackupStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const pendingRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyRef = useRef(false);
  const accountRef = useRef<string | null>(null);
  const financeRevisions = useRef(new Map<string, string>());
  const financeWrite = useRef<Promise<void>>(Promise.resolve());
  const retryRestore = useRef<(() => Promise<void>) | null>(null);

  // رفع المفاتيح المعلّقة إلى السحابة
  const flush = useRef(async (uid: string) => {
    if (!readyRef.current || accountRef.current !== uid) return;
    const keys = Array.from(pendingRef.current).filter((key) => ownsBackupKey(key, uid));
    pendingRef.current.clear();
    if (!keys.length) return;
    const rows = keys.map((key) => {
      const raw = localStorage.getItem(key);
      let parsed: unknown = raw;
      if (raw != null) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
      }
      return { user_id: uid, data_key: key, value: raw == null ? null : (parsed as never) };
    });
    try {
      setStatus("saving");
      const ordinary = rows.filter((row) => !isFinanceBackup(row.data_key));
      if (ordinary.length) {
        const { error } = await supabase.from("user_backups").upsert(ordinary, { onConflict: "user_id,data_key" });
        if (error) throw error;
      }
      const writeFinance = financeWrite.current.then(async () => {
        for (const row of rows.filter((candidate) => isFinanceBackup(candidate.data_key))) {
          if (accountRef.current !== uid) return;
          const revision = financeRevisions.current.get(row.data_key);
          const table = supabase.from("user_backups");
          const result = revision
            ? await table.update({ value: row.value }).eq("user_id", uid).eq("data_key", row.data_key)
                .eq("updated_at", revision).select("updated_at").maybeSingle()
            : await table.insert(row).select("updated_at").single();
          if (result.error || !result.data) throw result.error ?? new Error("Finance backup changed on another device");
          if (accountRef.current !== uid) return;
          financeRevisions.current.set(row.data_key, result.data.updated_at);
          setLocalStamp(row.data_key, new Date(result.data.updated_at).getTime());
        }
      });
      financeWrite.current = writeFinance.catch(() => {});
      await writeFinance;
      if (accountRef.current !== uid) return;
      const now = Date.now();
      ordinary.forEach((row) => setLocalStamp(row.data_key, now));
      setLastSyncedAt(new Date(now));
      setStatus("saved");
    } catch (e) {
      console.error("cloud backup push error", e);
      if (accountRef.current !== uid) return;
      keys.forEach((k) => pendingRef.current.add(k));
      setStatus("error");
    }
  }).current;

  useEffect(() => {
    accountRef.current = userId;
    readyRef.current = false;
    pendingRef.current.clear();
    financeRevisions.current = new Map();
    if (!userId) return;
    let cancelled = false;
    let restoring = false;

    const queue = (key: string) => {
      if (!ownsBackupKey(key, userId)) return;
      if (!readyRef.current) return;
      pendingRef.current.add(key);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(userId), PUSH_DEBOUNCE_MS);
    };

    const unpatch = patchLocalStorage(queue);

    const restore = async () => {
      if (restoring || cancelled) return;
      restoring = true;
      setStatus("restoring");
      try {
        const { data, error } = await supabase
          .from("user_backups")
          .select("data_key, value, updated_at")
          .eq("user_id", userId);
        if (error) throw error;
        if (cancelled) return;

        let changed = 0;
        for (const row of data || []) {
          const key = row.data_key as string;
          if (!shouldSync(key) || !ownsBackupKey(key, userId)) continue;
          if (isFinanceBackup(key)) financeRevisions.current.set(key, row.updated_at);
          const remoteTs = new Date(row.updated_at as string).getTime();
          const current = localStorage.getItem(key);
          const remoteValue = row.value == null ? null : JSON.stringify(row.value);
          if (remoteValue == null) continue;
          const isNewer = remoteTs > localStamp(key);
          if (current == null || (isNewer && current !== remoteValue)) {
            localStorage.setItem(key, remoteValue);
            setLocalStamp(key, remoteTs);
            changed++;
          }
        }

        // رفع أي بيانات محلية غير موجودة في السحابة
        const remoteKeys = new Set((data || []).map((r) => r.data_key as string));
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key || !shouldSync(key) || !ownsBackupKey(key, userId) || remoteKeys.has(key)) continue;
          pendingRef.current.add(key);
        }

        readyRef.current = true;
        setLastSyncedAt(new Date());
        setStatus("saved");
        if (pendingRef.current.size) void flush(userId);
        if (changed > 0) {
          // إعادة تحميل مرة واحدة حتى تقرأ الشاشات البيانات المستعادة
          const marker = `cloud_restored_${userId}`;
          if (!sessionStorage.getItem(marker)) {
            sessionStorage.setItem(marker, "1");
            window.location.reload();
          }
        }
      } catch (e) {
        console.error("cloud backup restore error", e);
        if (!cancelled) {
          readyRef.current = false;
          setStatus("error");
        }
      } finally {
        restoring = false;
      }
    };

    retryRestore.current = restore;
    void restore();

    const onBeforeUnload = () => {
      if (pendingRef.current.size) void flush(userId);
    };
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      cancelled = true;
      accountRef.current = null;
      retryRestore.current = null;
      readyRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
      unpatch();
    };
  }, [userId, flush]);

  /** رفع فوري لكل البيانات (يُستخدم قبل تسجيل الخروج أو عند الضغط على "حفظ الآن") */
  const backupNow = async () => {
    if (!userId) return;
    if (!readyRef.current) {
      await retryRestore.current?.();
      if (!readyRef.current) return;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !isFinanceBackup(key) && shouldSync(key) && ownsBackupKey(key, userId)) pendingRef.current.add(key);
    }
    await flush(userId);
  };

  return { status, lastSyncedAt, backupNow };
}
