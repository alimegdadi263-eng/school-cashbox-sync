import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, CalendarDays, Files, Inbox, Printer, RefreshCw, Search, School as SchoolIcon } from "lucide-react";
import AnnualInventoryArchive from "@/components/AnnualInventoryArchive";
import RemoveSchoolReportButton from "@/components/RemoveSchoolReportButton";
import WithdrawMessageButton from "@/components/WithdrawMessageButton";
import SchoolMaterialNeeds from "@/components/SchoolMaterialNeeds";
import SchoolRegisterMatching, { PagesTable, registerLabel, SchoolRegisterSender } from "@/components/SchoolRegisterMatching";
import { SchoolSupplyFormInbox } from "@/components/DirectorateSupplyForms";
import type { RegisterPage } from "@/lib/schoolRegisterPages";
import { DirectorateLibrary } from "@/components/LibraryRegister";
import SchoolSupplies from "@/components/SchoolSupplies";
import type { Duty } from "@/lib/directorateSupplies";
import { Button } from "@/components/ui/button";
import { ministryLogo, ministryName, directorateName } from "@/lib/directorateBrand";
import { supabase } from "@/integrations/supabase/client";
import {
  loadInventoryAccess, type InventoryLine, type InventoryReport, type InventorySchool,
  type InventorySubmission, type ReportKind, type SavedSchoolRegister,
} from "@/lib/inventoryExchange";

const kinds: Record<ReportKind, string> = {
  library_register: "سجل المكتبة",
  school_register: "سجل جرد محفوظ من المدرسة",
  inventory: "تقرير جرد", feedback: "ملاحظات المديرية", request: "طلب تحديث جرد", reply: "رد المدرسة",
  school_message: "رسالة من المدرسة", directorate_message: "رسالة من المديرية",
};
const isReportKind = (value: string): value is ReportKind => value in kinds;
const toReport = (row: Omit<InventoryReport, "kind"> & { kind: string }): InventoryReport =>
  ({ ...row, kind: isReportKind(row.kind) ? row.kind : "inventory" });
const categories: Record<string, string> = {
  sports: "المواد الرياضية", vocational: "المواد المهنية", furniture: "الأثاث المدرسي",
  computers: "الحاسوب", physics_lab: "مختبر الفيزياء", biology_lab: "مختبر الأحياء",
  chemistry_lab: "مختبر الكيمياء", textbooks: "الكتب المدرسية", other: "مواد أخرى",
};
const dateFormat = new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });
const reportFields = "id,sender_id,kind,note,parent_id,items,created_at,is_education_circular";
const fieldStyle = "w-full rounded-md border border-input bg-background px-3 py-2";

type Props = {
  userId: string;
  directorate?: boolean;
  staffDuty?: Duty;
  initialSchool?: string;
  isEducationDirector?: boolean;
  collectInventory?: () => Promise<InventoryLine[]>;
  collectRegisterPages?: () => Promise<RegisterPage[]>;
  collectSavedRegisters?: () => Promise<SavedSchoolRegister[]>;
};

export default function InventoryExchange({ userId, directorate = false, staffDuty, initialSchool, isEducationDirector, collectInventory, collectSavedRegisters, collectRegisterPages }: Props) {
  const [schools, setSchools] = useState<InventorySchool[]>([]);
  const [school, setSchool] = useState("");
  const [schoolSearch, setSchoolSearch] = useState("");
  const [pendingSchools, setPendingSchools] = useState<Record<string, number>>({});
  const [access, setAccess] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [reload, setReload] = useState(0);
  const [accessMessage, setAccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    const accessKey = "inventory-exchange-school/" + userId;
    if (!directorate) {
      try {
        const saved = localStorage.getItem(accessKey);
        if (saved) {
          setSchool(saved);
          setAccess("ready");
        } else setAccess("loading");
      } catch {
        setAccess("loading");
      }
    } else setAccess("loading");
    void loadInventoryAccess(userId).then(({ member, schools: available }) => {
      if (!active) return;
      if (directorate ? !staffDuty && !member?.directorate_code : !member?.school_code) {
        if (!directorate) localStorage.removeItem(accessKey);
        setAccess("denied");
        return;
      }
      if (!directorate && member?.school_code) localStorage.setItem(accessKey, member.school_code);
      setSchools(available);
      setSchool(available.find(({ code }) => code === initialSchool)?.code ?? available[0]?.code ?? "");
      setAccess("ready");
    }).catch((error: unknown) => {
      if (!active) return;
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (code === "PGRST205" || code === "42P01") {
        setAccessMessage("خدمة الجرد غير مهيّأة على Supabase. اطلب من مدير النظام تطبيق تحديث قاعدة البيانات.");
      } else if (code === "42501" || code === "PGRST301") {
        setAccessMessage("تعذر التحقق من صلاحية حسابك. سجّل الدخول مجددًا أو راجع مدير النظام.");
      } else {
        setAccessMessage("تعذر الوصول إلى خدمة الجرد على Supabase. إذا كان اتصالك يعمل، اطلب من مدير النظام التحقق من عنوان المشروع وحالته.");
      }
      setAccess((current) => current === "ready" ? current : "error");
    });
    return () => { active = false; };
  }, [userId, directorate, staffDuty, reload, initialSchool]);

  useEffect(() => {
    if (!staffDuty) return;
    let active = true;
    const refresh = () => {
      void Promise.resolve(supabase.rpc("list_pending_school_registers")).then(({ data, error }) => {
        if (active && !error && data) setPendingSchools(Object.fromEntries(data.map((row) => [row.school_code, row.pending])));
      }).catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [staffDuty, userId]);

  if (access === "loading") return <p role="status">جارٍ التحقق من صلاحية الجرد…</p>;
  if (access === "denied") return <p>هذا الحساب غير مفعّل لتبادل تقارير الجرد.</p>;
  if (access === "error") return <div className="space-y-3"><p role="alert">{accessMessage}</p><Button onClick={() => setReload(reload + 1)}>إعادة المحاولة</Button></div>;
  if (!school && !staffDuty) return <p>لا توجد مدارس مرتبطة بهذا الحساب.</p>;

  const schoolName = schools.find((entry) => entry.code === school)?.name ?? school;
  const schoolReports = <SchoolReports key={userId + "/" + school}
    userId={userId} school={school} schoolName={schoolName} directorate={directorate} staffDuty={staffDuty} isEducationDirector={isEducationDirector} collectInventory={collectInventory} collectSavedRegisters={collectSavedRegisters} collectRegisterPages={collectRegisterPages} />;

  if (!directorate) return <section dir="rtl">{schoolReports}</section>;

  const query = schoolSearch.trim().toLowerCase();
  const visibleSchools = schools.filter((entry) => (entry.name + " " + entry.code).toLowerCase().includes(query));

  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(250px,300px)_minmax(0,1fr)]">
    <aside aria-label="دليل المدارس" className="overflow-hidden rounded-2xl border border-[#d8e4db] bg-white lg:sticky lg:top-5">
      <div className="space-y-4 border-b border-[#e2e9e3] p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-bold text-[#173e31]"><SchoolIcon size={19} /> دليل المدارس</h2>
          <span className="rounded-full bg-[#edf4ef] px-2.5 py-1 text-xs font-semibold text-[#214f3d]">{schools.length} مدارس</span>
        </div>
        <label className="relative block">
          <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
          <input className="h-10 w-full rounded-lg border bg-[#f7faf7] pr-9 pl-2 text-sm"
            aria-label="ابحث عن مدرسة" placeholder="اسم المدرسة أو رمزها"
            value={schoolSearch} onChange={(event) => setSchoolSearch(event.target.value)} />
        </label>
      </div>
      <div className="max-h-48 space-y-1 overflow-y-auto p-2 lg:max-h-[65vh]">
        {visibleSchools.map((entry) => <button key={entry.code} type="button"
          className={`w-full rounded-xl border px-3 py-3 text-right text-sm transition ${entry.code === school
            ? "border-[#91b2a0] bg-[#edf5ef] font-bold text-[#173e31]"
            : "border-transparent hover:bg-[#f5f8f5]"}`}
          aria-pressed={entry.code === school} onClick={() => setSchool(entry.code)}>
          <span className="block break-words">{entry.name}
            {pendingSchools[entry.code] > 0 && <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{pendingSchools[entry.code]} وارد</span>}
          </span>
          <bdi className="mt-0.5 block text-xs font-normal text-muted-foreground">{entry.code}</bdi>
        </button>)}
        {!visibleSchools.length && <p className="p-3 text-sm text-muted-foreground">لم تُطابق أي مدرسة البحث.</p>}
      </div>
    </aside>
    <section className="min-w-0 space-y-4" aria-label="المدرسة المحددة">
      {staffDuty && <DirectorateSchoolDirectory />}
      {school ? schoolReports : <p>ما في مدارس مرتبطة لإرسال الجرد حاليًا.</p>}
    </section>
  </div>;
}
function DirectorateSchoolDirectory() {
  const [names, setNames] = useState<string[]>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  async function load() {
    setError(false);
    try {
      const { data, error: failure } = await supabase.from("directorate_school_directory").select("name").order("list_order");
      if (failure) throw failure;
      setNames(data.map((entry) => entry.name));
    } catch {
      setError(true);
    }
  }
  return <details className="space-y-3 rounded-xl border bg-white p-4" onToggle={(event) => {
    if (event.currentTarget.open && !names) void load();
  }}>
    <summary className="cursor-pointer font-bold">دليل مدارس المديرية {names ? "(" + names.length + ")" : ""}</summary>
    <p className="text-sm text-muted-foreground">الدليل يعرض جميع أسماء المدارس. لعرض الجرد، اختر مدرسة مرتبطة من قائمة المدارس.</p>
    {error ? <Button variant="outline" onClick={() => void load()}>إعادة تحميل الدليل</Button> : !names ? <p>جارٍ التحميل…</p> :
      <><label className="block text-sm">ابحث في الدليل
        <input className={fieldStyle} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label><ul className="max-h-60 list-disc space-y-1 overflow-auto ps-6 text-sm">
        {names.filter((name) => name.includes(query.trim())).map((name) => <li key={name}>{name}</li>)}
      </ul></>}
  </details>;
}

function InventoryTable({ items }: { items: InventoryLine[] }) {
  if (!items.length) return <p className="text-muted-foreground">التقرير لا يحتوي على أصناف.</p>;
  return <div className="overflow-x-auto">
    <table className="w-full min-w-[42rem] text-right text-sm">
      <thead><tr className="border-b">
        {["التصنيف", "المادة", "الرصيد", "الموجود", "النقص", "الزيادة", "كمية الإتلاف"].map((header) =>
          <th key={header} scope="col" className="p-2">{header}</th>)}
      </tr></thead>
      <tbody>{items.map((line, index) => <tr key={index} className="border-b">
        {[registerLabel(line.category, categories), line.name, line.balance, line.existing, line.shortage, line.surplus, line.disposal].map(
          (value, column) => <td key={column} className="p-2">{value}</td>,
        )}
      </tr>)}</tbody>
    </table>
  </div>;
}

const inventoryRowsPerPage = 9;

function PrintableInventory({ items, schoolName }: { items: InventoryLine[]; schoolName: string }) {
  if (!items.length) return <p>التقرير لا يحتوي على أصناف.</p>;

  const grouped = new Map<string, InventoryLine[]>();
  for (const item of items) {
    const rows = grouped.get(item.category) ?? [];
    rows.push(item);
    grouped.set(item.category, rows);
  }

  return [...grouped.entries()].flatMap(([category, rows]) => {
    const heading = registerLabel(category, categories);
    const totalPages = Math.ceil(rows.length / inventoryRowsPerPage);
    return Array.from({ length: totalPages }, (_, page) => {
      const first = page * inventoryRowsPerPage;
      return <section className="directorate-inventory-page" key={category + "/" + page}>
        <h3>نموذج جرد مستودعات المدارس ({heading})</h3>
        <p className="directorate-inventory-page-number">المدرسة {schoolName}</p>
        {totalPages > 1 && <p className="directorate-inventory-page-number">صفحة {page + 1} من {totalPages}</p>}
        <table aria-label={`جدول جرد ${heading}`}>
          <colgroup>
            <col className="directorate-inventory-number" />
            <col className="directorate-inventory-item" />
            <col span={4} />
            <col className="directorate-inventory-note" />
          </colgroup>
          <thead><tr>
            {["رقم السجل", "اللوازم", "الرصيد الفعلي", "الموجود", "النقص", "الزيادة", "ملاحظات"].map((label) =>
              <th key={label} scope="col">{label}</th>,
            )}
          </tr></thead>
          <tbody>
            {Array.from({ length: inventoryRowsPerPage }, (_, row) => {
              const index = first + row;
              const item = rows[index];
              const cells = item ? [
                index + 1, item.name, item.balance, item.existing, item.shortage || "", item.surplus || "",
                item.disposal ? `كمية الإتلاف: ${item.disposal}` : "",
              ] : ["", "", "", "", "", "", ""];
              return <tr key={index}>{cells.map((value, column) => <td key={column}>{value}</td>)}</tr>;
            })}
          </tbody>
        </table>
      </section>;
    });
  });
}

function CircularReadStatus({ report, school }: { report: string; school: string }) {
  const [delivery, setDelivery] = useState<{ read_at: string | null }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => supabase.from("education_circular_deliveries").select("read_at")
      .eq("school_code", school).eq("report_id", report).maybeSingle())
      .then(({ data }) => { if (active && data) setDelivery(data); }).catch(() => {});
    return () => { active = false; };
  }, [report, school]);
  async function confirm() {
    setBusy(true);
    setError(false);
    try {
      const { data, error: failure } = await supabase.rpc("read_education_circular", { p_report: report });
      if (failure || !data) throw failure;
      setDelivery({ read_at: data });
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  if (!delivery) return null;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <span>تعميم مدير التربية</span>
    {delivery.read_at ? <span>تم تأكيد القراءة</span> :
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void confirm()}>تأكيد القراءة</Button>}
    {error && <span role="alert">تعذر تسجيل القراءة.</span>}
  </div>;
}

function SchoolReports({ userId, school, schoolName, directorate, staffDuty, isEducationDirector, collectInventory, collectSavedRegisters, collectRegisterPages }: Props & { school: string; schoolName: string }) {
  const canSend = staffDuty !== "records";
  const [view, setView] = useState<"inventory" | "messages" | "history" | "library" | "matching" | "incoming">("inventory");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sourcePages, setSourcePages] = useState<{ rows: RegisterPage[]; total: number; categories: Record<string, number>; has_source?: boolean }>();
  const hasSource = !!(sourcePages?.has_source || Object.keys(sourcePages?.categories ?? {}).length);
  const [sourceError, setSourceError] = useState(false);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceOffset, setSourceOffset] = useState(0);
  const [itemSearch, setItemSearch] = useState("");
  const [reports, setReports] = useState<InventoryReport[]>([]);
  const [latest, setLatest] = useState<InventoryReport | null>(null);
  const [limit, setLimit] = useState(20);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [note, setNote] = useState("");
  const [printReport, setPrintReport] = useState<InventoryReport | null>(null);
  const [target, setTarget] = useState<InventoryReport | null>(null);
  const [kind, setKind] = useState<ReportKind>(directorate ? "request" : "inventory");
  const [savedRegisters, setSavedRegisters] = useState<SavedSchoolRegister[]>([]);
  const [savedKey, setSavedKey] = useState("");
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    if (!printReport) return;
    const finish = () => setPrintReport(null);
    window.addEventListener("afterprint", finish, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", finish);
    };
  }, [printReport]);

  const outboxKey = "inventory-exchange-outbox/" + userId + "/" + school;
  const [pending, setPending] = useState(() => !!localStorage.getItem(outboxKey));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setReadError(false);
    void Promise.all([
      supabase.from("inventory_reports").select(reportFields).eq("school_code", school)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1),
      supabase.from("inventory_reports").select(reportFields).eq("school_code", school).eq("kind", "inventory")
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    ]).then(([history, inventory]) => {
      if (!active) return;
      if (history.error || inventory.error) setReadError(true);
      else {
        setReports(history.data.map(toReport));
        setLatest(inventory.data ? toReport(inventory.data) : null);
      }
      setLoading(false);
    }).catch(() => { if (active) { setReadError(true); setLoading(false); } });
    return () => { active = false; };
  }, [school, limit, revision]);

  useEffect(() => {
    if (!staffDuty || view !== "inventory") return;
    let active = true;
    setSourceLoading(true);
    setSourceError(false);
    const timer = window.setTimeout(() => {
      void Promise.resolve(supabase.rpc("get_school_source_register_pages", {
        p_school: school, ...(categoryFilter ? { p_category: categoryFilter } : {}),
        ...(itemSearch.trim() ? { p_search: itemSearch.trim() } : {}), p_offset: sourceOffset,
      })).then(({ data, error }) => {
        if (!active) return;
        if (error) setSourceError(true);
        else if (data && typeof data === "object" && "rows" in data) setSourcePages(data as typeof sourcePages);
        setSourceLoading(false);
      }).catch(() => { if (active) { setSourceError(true); setSourceLoading(false); } });
    }, itemSearch.trim() ? 200 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [staffDuty, view, school, categoryFilter, itemSearch, sourceOffset, revision]);

  async function send(create?: () => Promise<InventorySubmission>) {
    if (!canSend || sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice("");
    try {
      const saved = localStorage.getItem(outboxKey);
      if (!saved && !create) return;
      const payload: InventorySubmission = saved ? JSON.parse(saved) : await create!();
      if (!saved) {
        if (localStorage.getItem(outboxKey)) {
          setPending(true);
          setNotice("يوجد تقرير آخر بانتظار الإرسال على هذا الجهاز.");
          return;
        }
        localStorage.setItem(outboxKey, JSON.stringify(payload));
      }
      setPending(true);
      if (!navigator.onLine) {
        setNotice("حُفظ التقرير على هذا الجهاز بانتظار عودة الاتصال.");
        return;
      }
      const { error } = await supabase.rpc("send_inventory_report", payload);
      if (error) {
        setNotice(error.code === "42501" ? "الحساب لا يملك صلاحية الإرسال." :
          error.code === "22023" ? "بيانات التقرير غير صالحة. احذف التقرير المعلّق وراجع البيانات." :
          "تعذر الإرسال. التقرير محفوظ على هذا الجهاز ويمكن إعادة المحاولة.");
        return;
      }
      const current = localStorage.getItem(outboxKey);
      if (current && JSON.parse(current).report_id === payload.report_id) localStorage.removeItem(outboxKey);
      setPending(!!localStorage.getItem(outboxKey));
      setTarget(null);
      setNote("");
      setKind(directorate ? "request" : "inventory");
      setNotice("تم إرسال التقرير.");
      setRevision((value) => value + 1);
    } catch (error) {
      setNotice(error instanceof Error && error.name === "InventoryReadError" ? error.message :
        "تعذر تجهيز التقرير أو إرساله. تحقق من التخزين المحلي والاتصال.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const retry = useRef(send);
  retry.current = send;
  useEffect(() => {
    const resend = () => { void retry.current(); };
    if (!canSend) return;
    if (localStorage.getItem(outboxKey) && navigator.onLine) resend();
    window.addEventListener("online", resend);
    return () => window.removeEventListener("online", resend);
  }, [outboxKey, canSend]);

  async function showSchoolRegisters() {
    if (!collectSavedRegisters) return;
    setArchiveLoading(true);
    setNotice("");
    try {
      const rows = await collectSavedRegisters();
      setTarget(null);
      setSavedRegisters(rows);
      setSavedKey(rows[0]?.key ?? "");
      setKind("school_register");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر تحميل السجلات المحفوظة.");
    } finally {
      setArchiveLoading(false);
    }
  }

  const selectedRegister = savedRegisters.find((record) => record.key === savedKey);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === "school_register" ? !selectedRegister : kind !== "inventory" && !note.trim()) return;
    void send(async () => ({
      report_id: crypto.randomUUID(),
      target_school: school,
      report_kind: kind,
      report_note: kind === "school_register" ? selectedRegister!.label : note.trim(),
      report_items: kind === "school_register" ? selectedRegister!.items :
        kind === "inventory" && collectInventory ? await collectInventory() : [],
      ...(target ? { reply_to: target.id } : {}),
    }));
  }

  function mayRemove(report: InventoryReport) {
    return (staffDuty === "head" || (!directorate && report.sender_id === userId)) &&
      ["inventory", "school_register", "library_register"].includes(report.kind);
  }

  function onReportRemoved(id: string) {
    setReports((current) => current.filter((report) => report.id !== id));
    setLatest((current) => current?.id === id ? null : current);
    setNotice("تم حذف التقرير من القوائم.");
    setRevision((value) => value + 1);
  }

  const items = (latest?.items ?? []) as InventoryLine[];
  const availableCategories = [...new Set(items.map((item) => item.category))];
  const categoryCounts = new Map<string, number>();
  for (const item of items) categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + 1);
  const itemQuery = itemSearch.trim().toLowerCase();
  const visibleItems = items.filter((item) =>
    (!categoryFilter || item.category === categoryFilter) && item.name.toLowerCase().includes(itemQuery),
  );
  const visibleReports = reports.slice(0, limit).filter((report) =>
    !directorate || (report.kind !== "library_register" &&
      (view === "history" ? ["inventory", "school_register"].includes(report.kind) : !["inventory", "school_register"].includes(report.kind))),
  );
  const views = [
    { id: "inventory", label: staffDuty ? "سجلات المدرسة" : "الجرد الحالي", icon: Archive },
    { id: "messages", label: "المراسلات", icon: Inbox },
    { id: "history", label: "سجل التقارير", icon: Files },
  ] as const;

  return <div className="space-y-5">
    {directorate ? <>
      <div className="overflow-hidden rounded-2xl border border-[#cfdfd2] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#e9f2eb] px-5 py-5 sm:px-6">
          <div>
            <h2 className="break-words text-xl font-extrabold text-[#143e30] sm:text-2xl">{schoolName}</h2>
            <bdi className="mt-1 block text-xs font-medium text-[#466451]">{school}</bdi>
          </div>
          <Button type="button" variant="outline" className="gap-2 bg-white" disabled={loading}
            onClick={() => setRevision((value) => value + 1)}><RefreshCw size={15} /> تحديث التقارير</Button>
        </div>
        <dl className="grid grid-cols-2 gap-3 px-4 py-4 sm:grid-cols-4 sm:px-6">
          <div className="border-s-2 border-[#d4b568] ps-3">
            <dt className="text-xs text-muted-foreground">الأصناف المسجّلة</dt>
            <dd className="mt-1 text-lg font-bold">{latest ? items.length : "—"}</dd>
          </div>
          <div className="border-s-2 border-[#d4b568] ps-3">
            <dt className="text-xs text-muted-foreground">التصنيفات</dt>
            <dd className="mt-1 text-lg font-bold">{latest ? availableCategories.length : "—"}</dd>
          </div>
          <div className="border-s-2 border-[#d4b568] ps-3">
            <dt className="text-xs text-muted-foreground">أصناف فيها نقص</dt>
            <dd className="mt-1 text-lg font-bold">{latest ? items.filter((item) => item.shortage > 0).length : "—"}</dd>
          </div>
          <div className="border-s-2 border-[#d4b568] ps-3">
            <dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays size={13}/> آخر جرد مستلم</dt>
            <dd className="mt-2 text-xs font-semibold">{latest ? dateFormat.format(new Date(latest.created_at)) : "لم يُرسل بعد"}</dd>
          </div>
        </dl>
      </div>
      <nav aria-label="خيارات المدرسة" className="flex flex-wrap gap-2 rounded-xl border border-[#d8e4db] bg-white p-2">
        {staffDuty && <Button type="button" size="sm" variant={view === "matching" ? "default" : "outline"}
          aria-pressed={view === "matching"} onClick={() => setView("matching")}>سجلات المديرية</Button>}
        {staffDuty && <Button type="button" size="sm" variant={view === "incoming" ? "default" : "outline"}
          aria-pressed={view === "incoming"} onClick={() => setView("incoming")}>الوارد والاعتماد</Button>}
        {staffDuty && <Button type="button" size="sm" variant={view === "library" ? "default" : "ghost"}
          aria-pressed={view === "library"} onClick={() => setView("library")}>سجل المكتبة</Button>}
        {views.map(({ id, label, icon: Icon }) => <Button type="button" key={id}
          variant={view === id ? "default" : "ghost"} size="sm" aria-pressed={view === id}
          className="gap-2" onClick={() => setView(id)}><Icon size={16}/>{label}</Button>)}
      </nav>
    </> : <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">الجرد والمراسلات</h2>
      <Button type="button" variant="outline" onClick={() => setRevision((value) => value + 1)}>تحديث التقارير</Button>
    </div>}
    {loading && <p role="status">جارٍ تحميل التقارير…</p>}
    {staffDuty === "head" && view !== "messages" && notice && <p role="status">{notice}</p>}
    {readError && <p role="alert">تعذر تحميل التقارير. تحقق من اتصال الإنترنت وحاول مرة ثانية.</p>}
    <section hidden={directorate && view !== "inventory"} className="space-y-3 rounded-xl border bg-white p-4 sm:p-5">
      <h3 className="font-semibold">{staffDuty ? "المواد المرسلة من المدرسة" : "آخر جرد أرسلته المدرسة"}</h3>
      {staffDuty && <nav aria-label="سجلات المواد المدرسية" className="flex flex-wrap gap-2">
        <Button size="sm" variant={!categoryFilter ? "default" : "outline"} aria-pressed={!categoryFilter}
          onClick={() => { setCategoryFilter(""); setSourceOffset(0); }}>كل السجلات</Button>
        {[...new Set([...Object.keys(categories), "library", ...Object.keys(sourcePages?.categories ?? {}), ...availableCategories])].map((id) => <Button key={id} size="sm"
          variant={categoryFilter === id ? "default" : "outline"} aria-pressed={categoryFilter === id}
          onClick={() => { setCategoryFilter(id); setSourceOffset(0); }}>{registerLabel(id, { ...categories, library: "المكتبة" })}
          {sourcePages ? " (" + (sourcePages.categories[id] ?? 0) + ")" : latest ? " (" + (categoryCounts.get(id) ?? 0) + ")" : ""}</Button>)}
      </nav>}
      {staffDuty && <label className="block space-y-1 text-sm"><span>البحث في مواد المدرسة</span>
        <input className={fieldStyle} value={itemSearch} onChange={(event) => { setItemSearch(event.target.value); setSourceOffset(0); }} />
      </label>}
      {staffDuty && sourceError && <p className="text-sm text-muted-foreground">تعذر تحميل صفحات السجلات المرسلة.</p>}
      {staffDuty && sourceLoading && !sourcePages && <p role="status">جارٍ تحميل سجلات المدرسة…</p>}
      {staffDuty && sourcePages && hasSource && <>
        {sourceLoading ? <p role="status">جارٍ تحديث المواد…</p> : sourcePages.rows.length
          ? <PagesTable rows={sourcePages.rows} /> : <p>لا توجد مواد مرسلة في هذا التصنيف أو البحث.</p>}
        <div className="flex gap-2">
          {sourceOffset > 0 && <Button variant="outline" disabled={sourceLoading} onClick={() => setSourceOffset(sourceOffset - 100)}>السابق</Button>}
          {sourceOffset + 100 < sourcePages.total && <Button variant="outline" disabled={sourceLoading} onClick={() => setSourceOffset(sourceOffset + 100)}>التالي</Button>}
        </div>
      </>}
      {latest ? <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{dateFormat.format(new Date(latest.created_at))}</p>
          <div className="flex flex-wrap gap-2">
            {directorate && <Button type="button" variant="outline" className="gap-2" onClick={() => setPrintReport({ ...latest })}><Printer size={16}/>طباعة تقرير مروّس</Button>}
            {mayRemove(latest) && <RemoveSchoolReportButton key={latest.id} report={latest.id} {...{ school, schoolName }}
              date={dateFormat.format(new Date(latest.created_at))} onRemoved={() => onReportRemoved(latest.id)} />}
          </div>
        </div>
        {directorate && !staffDuty && items.length > 0 && <div className="grid gap-3 rounded-lg bg-[#f3f7f3] p-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span>البحث في الأصناف</span>
            <input className={fieldStyle} value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} />
          </label>
          {!staffDuty && <label className="space-y-1 text-sm"><span>تصنيف الأصناف</span>
            <select className={fieldStyle} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">كل التصنيفات</option>
              {availableCategories.map((id) => <option key={id} value={id}>{registerLabel(id, categories)}</option>)}
            </select>
          </label>}
        </div>}
        {(!staffDuty || !hasSource) && (
          directorate && items.length > 0 && !visibleItems.length
            ? <p className="text-sm text-muted-foreground">لا توجد أصناف تطابق البحث أو التصنيف.</p>
            : <InventoryTable items={directorate ? visibleItems : items} />
        )}
      </> : !loading && !readError && (!staffDuty || (!sourceLoading && !sourceError && !hasSource)) &&
        <p>لا توجد مواد مرسلة لهذه المدرسة. تظهر مواد الجهاز بعد إرسال الجرد أو السجلات من برنامج المدرسة.</p>}
    </section>
    {staffDuty && view === "library" && <DirectorateLibrary key={school} school={school} schoolName={schoolName} canRemove={staffDuty === "head"} />}
    {staffDuty && (view === "matching" || view === "incoming") &&
      <SchoolRegisterMatching key={school + "/" + view} school={school} name={schoolName} view={view === "incoming" ? "incoming" : "approved"} isEducationDirector={isEducationDirector} />}
    {!directorate && school && <SchoolSupplyFormInbox key={school} school={school} />}
    {!directorate && school && <SchoolMaterialNeeds school={school} />}
    {!directorate && collectRegisterPages && <SchoolRegisterSender userId={userId} collect={collectRegisterPages} />}
    {!directorate && <AnnualInventoryArchive school={{ code: school, name: schoolName }} userId={userId} />}
    {(!directorate || (staffDuty && view === "inventory")) && <SchoolSupplies key={school + "/" + revision} school={school} compare={!!staffDuty} />}
    {canSend && <form id="inventory-report-form" hidden={directorate && view !== "messages"} onSubmit={submit} className="space-y-3 rounded-xl border bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{kinds[kind]}</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy || pending} onClick={() => {
            setTarget(null);
            setKind(directorate ? "request" : "inventory");
          }}>{directorate ? "طلب تحديث جرد" : "تقرير جرد جديد"}</Button>
          {!directorate && collectSavedRegisters && <Button type="button" variant="outline" size="sm" disabled={busy || pending || archiveLoading}
            onClick={() => void showSchoolRegisters()}>{archiveLoading ? "جارٍ تحميل السجلات…" : "إرسال سجل جرد محفوظ"}</Button>}
          <Button type="button" variant="outline" size="sm" disabled={busy || pending} onClick={() => {
            setTarget(null);
            setKind(directorate ? "directorate_message" : "school_message");
          }}>رسالة جديدة</Button>
        </div>
      </div>
      {kind === "inventory" && <p className="text-sm text-muted-foreground">يُرسل الجرد الحالي لكل تصنيفات المدرسة.</p>}
      {target && <div className="flex flex-wrap items-center gap-2">
        <span>بخصوص {kinds[target.kind]} بتاريخ {dateFormat.format(new Date(target.created_at))}</span>
        <Button type="button" variant="outline" disabled={busy || pending} onClick={() => {
          setTarget(null); setKind(directorate ? "request" : "inventory");
        }}>إلغاء الربط</Button>
        {!directorate && (target.kind === "request" || target.kind === "feedback") && <Button type="button" variant="outline" disabled={busy || pending} onClick={() => setKind(kind === "reply" ? "inventory" : "reply")}>
          {kind === "reply" ? "إرسال جرد محدّث" : "إرسال رد نصي"}
        </Button>}
      </div>}
      {kind === "school_register" ? <label className="block space-y-2">
        <span>السجل المحفوظ</span>
        <select className={fieldStyle} disabled={busy || pending} value={savedKey} onChange={(event) => setSavedKey(event.target.value)}>
          {!savedRegisters.length && <option value="">لا توجد سجلات محفوظة على هذا الجهاز</option>}
          {savedRegisters.map((record) => <option key={record.key} value={record.key}>{record.label}</option>)}
        </select>
      </label> : <label className="block space-y-2">
        <span>{kind === "inventory" ? "ملاحظة (اختياري)" : kind.endsWith("_message") ? "نص الرسالة" : "نص التقرير"}</span>
        <textarea className={fieldStyle} value={note} maxLength={4000} onChange={(event) => setNote(event.target.value)}
          disabled={busy || pending} required={kind !== "inventory"} rows={3} />
      </label>}
      <div className="flex flex-wrap gap-2">
        {pending ? <>
          <Button type="button" disabled={busy} onClick={() => void send()}>إعادة إرسال التقرير المعلّق</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            localStorage.removeItem(outboxKey);
            setPending(false);
            setNotice("أزيل التقرير من قائمة الانتظار على هذا الجهاز.");
          }}>إزالة من الانتظار</Button>
        </> : <Button type="submit" disabled={busy || archiveLoading || (kind === "school_register" ? !selectedRegister : kind !== "inventory" && !note.trim())}>
          {busy ? "جارٍ الإرسال…" : kind === "inventory" ? "إرسال الجرد للمديرية" : kind === "school_register" ? "إرسال السجل للمديرية" : kind.endsWith("_message") ? "إرسال الرسالة" : "إرسال التقرير"}
        </Button>}
      </div>
      {notice && <p role="status">{notice}</p>}
    </form>}
    <section hidden={directorate && (view === "inventory" || view === "library" || view === "matching" || view === "incoming")} className="space-y-3">
      <h3 className="font-semibold">{directorate && view === "history" ? "تقارير الجرد السابقة" : "سجل الإرسال والردود"}</h3>
      {!loading && !readError && !visibleReports.length && <p className="rounded-lg border bg-white p-4 text-sm text-muted-foreground">لا توجد نتائج في هذا القسم ضمن السجل المعروض.</p>}
      {visibleReports.map((report) => {
        const isMessage = report.kind.endsWith("_message");
        const fromSchool = report.kind === "inventory" || report.kind === "library_register" || report.kind === "school_register" || report.kind === "reply" || report.kind === "school_message";
        const canRespond = canSend && Boolean(directorate) === fromSchool;
        const related = reports.find((entry) => entry.id === report.parent_id);
        return <article key={report.id} className="space-y-2 rounded-xl border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{kinds[report.kind]} · {fromSchool ? "من المدرسة" : "من المديرية"}</p>
            <time dateTime={report.created_at} className="text-sm text-muted-foreground">{dateFormat.format(new Date(report.created_at))}</time>
          </div>
          {related && <p className="text-sm text-muted-foreground">بخصوص {kinds[related.kind]} بتاريخ {dateFormat.format(new Date(related.created_at))}</p>}
          {!directorate && report.kind === "directorate_message" && <CircularReadStatus report={report.id} school={school} />}
          {report.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
          {(report.kind === "inventory" || report.kind === "school_register") && <details><summary className="cursor-pointer">عرض أصناف هذا التقرير</summary>
            <InventoryTable items={report.items as InventoryLine[]} />
          </details>}
          <div className="flex flex-wrap gap-2">
            {directorate && <Button variant="outline" size="sm" onClick={() => setPrintReport({ ...report })}>طباعة بترويسة المديرية</Button>}
            {directorate && report.kind === "directorate_message" && !report.is_education_circular &&
              (staffDuty === "head" || report.sender_id === userId) && <WithdrawMessageButton id={report.id} onWithdrawn={() => {
                setReports((current) => current.filter((entry) => entry.id !== report.id));
                setTarget((current) => current?.id === report.id ? null : current);
                setRevision((value) => value + 1);
              }} />}
            {mayRemove(report) &&
              <RemoveSchoolReportButton report={report.id} {...{ school, schoolName }} date={dateFormat.format(new Date(report.created_at))}
                onRemoved={() => onReportRemoved(report.id)} />}
          {canRespond && <Button variant="outline" size="sm" disabled={busy || pending} onClick={() => {
            setTarget(report);
            setKind(isMessage ? (directorate ? "directorate_message" : "school_message") : (directorate ? "feedback" : "reply"));
            if (directorate) setView("messages");
            requestAnimationFrame(() => document.getElementById("inventory-report-form")?.scrollIntoView?.({ block: "center" }));
          }}>{isMessage ? "الرد على الرسالة" : directorate ? "إرسال ملاحظات للمدرسة" : "الرد على المديرية"}</Button>}
          </div>
        </article>;
      })}
      {reports.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 20)}>عرض تقارير أقدم</Button>}
    </section>
    {directorate && printReport && createPortal(
      <article id="directorate-print" dir="rtl">
        <header>
          <img src={ministryLogo} alt="شعار الوزارة" />
          <div><p>{ministryName}</p><h1>{directorateName}</h1></div>
        </header>
        <h2>{kinds[printReport.kind]}</h2>
        <p>المدرسة {schoolName} <bdi>({school})</bdi></p>
        <p>تاريخ التقرير {dateFormat.format(new Date(printReport.created_at))}</p>
        {printReport.note && <p className="whitespace-pre-wrap">{printReport.note}</p>}
        {(printReport.kind === "inventory" || printReport.kind === "school_register") && <PrintableInventory items={printReport.items as InventoryLine[]} schoolName={schoolName} />}
      </article>, document.body,
    )}
  </div>;
}
