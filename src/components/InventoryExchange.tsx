import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { ministryLogo, ministryName, directorateName } from "@/lib/directorateBrand";
import { supabase } from "@/integrations/supabase/client";
import {
  loadInventoryAccess, type InventoryLine, type InventoryReport, type InventorySchool,
  type InventorySubmission, type ReportKind,
} from "@/lib/inventoryExchange";

const kinds: Record<ReportKind, string> = {
  inventory: "تقرير جرد", feedback: "ملاحظات المديرية", request: "طلب تحديث جرد", reply: "رد المدرسة",
  school_message: "رسالة من المدرسة", directorate_message: "رسالة من المديرية",
};
const categories: Record<string, string> = {
  sports: "المواد الرياضية", vocational: "المواد المهنية", furniture: "الأثاث المدرسي",
  computers: "الحاسوب", physics_lab: "مختبر الفيزياء", biology_lab: "مختبر الأحياء",
  chemistry_lab: "مختبر الكيمياء", textbooks: "الكتب المدرسية", other: "مواد أخرى",
};
const dateFormat = new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });
const reportFields = "id,kind,note,parent_id,items,created_at";
const fieldStyle = "w-full rounded-md border border-input bg-background px-3 py-2";

type Props = {
  userId: string;
  directorate?: boolean;
  collectInventory?: () => Promise<InventoryLine[]>;
};

export default function InventoryExchange({ userId, directorate = false, collectInventory }: Props) {
  const [schools, setSchools] = useState<InventorySchool[]>([]);
  const [school, setSchool] = useState("");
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
      if (!member || (directorate ? !member.directorate_code : !member.school_code)) {
        if (!directorate) localStorage.removeItem(accessKey);
        setAccess("denied");
        return;
      }
      if (!directorate && member.school_code) localStorage.setItem(accessKey, member.school_code);
      setSchools(available);
      setSchool(available[0]?.code ?? "");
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
  }, [userId, directorate, reload]);

  if (access === "loading") return <p role="status">جارٍ التحقق من صلاحية الجرد…</p>;
  if (access === "denied") return <p>هذا الحساب غير مفعّل لتبادل تقارير الجرد.</p>;
  if (access === "error") return <div className="space-y-3"><p role="alert">{accessMessage}</p><Button onClick={() => setReload(reload + 1)}>إعادة المحاولة</Button></div>;
  if (!school) return <p>لا توجد مدارس مرتبطة بهذا الحساب.</p>;

  return (
    <section className="space-y-5" dir="rtl">
      {directorate && <label className="block max-w-lg space-y-2">
        <span>المدرسة</span>
        <select className={fieldStyle} value={school} onChange={(event) => setSchool(event.target.value)}>
          {schools.map((entry) => <option key={entry.code} value={entry.code}>{entry.name} ({entry.code})</option>)}
        </select>
      </label>}
      <SchoolReports key={userId + "/" + school} userId={userId} school={school} schoolName={schools.find((entry) => entry.code === school)?.name ?? school} directorate={directorate} collectInventory={collectInventory} />
    </section>
  );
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
        {[categories[line.category] ?? line.category, line.name, line.balance, line.existing, line.shortage, line.surplus, line.disposal].map(
          (value, column) => <td key={column} className="p-2">{value}</td>,
        )}
      </tr>)}</tbody>
    </table>
  </div>;
}

function SchoolReports({ userId, school, schoolName, directorate, collectInventory }: Props & { school: string; schoolName: string }) {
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
        setReports(history.data);
        setLatest(inventory.data);
      }
      setLoading(false);
    }).catch(() => { if (active) { setReadError(true); setLoading(false); } });
    return () => { active = false; };
  }, [school, limit, revision]);

  async function send(create?: () => Promise<InventorySubmission>) {
    if (sending.current) return;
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
    if (localStorage.getItem(outboxKey) && navigator.onLine) resend();
    window.addEventListener("online", resend);
    return () => window.removeEventListener("online", resend);
  }, [outboxKey]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind !== "inventory" && !note.trim()) return;
    void send(async () => ({
      report_id: crypto.randomUUID(),
      target_school: school,
      report_kind: kind,
      report_note: note.trim(),
      report_items: kind === "inventory" && collectInventory ? await collectInventory() : [],
      ...(target ? { reply_to: target.id } : {}),
    }));
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">الجرد والمراسلات</h2>
      <Button type="button" variant="outline" onClick={() => setRevision(revision + 1)}>تحديث التقارير</Button>
    </div>
    {loading && <p role="status">جارٍ تحميل التقارير…</p>}
    {readError && <p role="alert">تعذر تحميل التقارير. تحقق من اتصال الإنترنت وحاول مرة ثانية.</p>}
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">آخر جرد أرسلته المدرسة</h3>
      {latest ? <>
                <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{dateFormat.format(new Date(latest.created_at))}</p>
          {directorate && <Button type="button" variant="outline" onClick={() => setPrintReport({ ...latest })}>طباعة تقرير مروّس</Button>}
        </div>
        <InventoryTable items={latest.items as InventoryLine[]} />
      </> : !loading && !readError && <p>لم ترسل المدرسة تقرير جرد بعد.</p>}
    </section>
    <form id="inventory-report-form" onSubmit={submit} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{kinds[kind]}</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy || pending} onClick={() => {
            setTarget(null);
            setKind(directorate ? "request" : "inventory");
          }}>{directorate ? "طلب تحديث جرد" : "تقرير جرد جديد"}</Button>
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
      <label className="block space-y-2">
        <span>{kind === "inventory" ? "ملاحظة (اختياري)" : kind.endsWith("_message") ? "نص الرسالة" : "نص التقرير"}</span>
        <textarea className={fieldStyle} value={note} maxLength={4000} onChange={(event) => setNote(event.target.value)}
          disabled={busy || pending} required={kind !== "inventory"} rows={3} />
      </label>
      <div className="flex flex-wrap gap-2">
        {pending ? <>
          <Button type="button" disabled={busy} onClick={() => void send()}>إعادة إرسال التقرير المعلّق</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            localStorage.removeItem(outboxKey);
            setPending(false);
            setNotice("أزيل التقرير من قائمة الانتظار على هذا الجهاز.");
          }}>إزالة من الانتظار</Button>
        </> : <Button type="submit" disabled={busy || (kind !== "inventory" && !note.trim())}>
          {busy ? "جارٍ الإرسال…" : kind === "inventory" ? "إرسال الجرد للمديرية" : kind.endsWith("_message") ? "إرسال الرسالة" : "إرسال التقرير"}
        </Button>}
      </div>
      {notice && <p role="status">{notice}</p>}
    </form>
    <section className="space-y-3">
      <h3 className="font-semibold">سجل الإرسال والردود</h3>
      {reports.slice(0, limit).map((report) => {
        const isMessage = report.kind.endsWith("_message");
        const fromSchool = report.kind === "inventory" || report.kind === "reply" || report.kind === "school_message";
        const canRespond = directorate === fromSchool;
        const related = reports.find((entry) => entry.id === report.parent_id);
        return <article key={report.id} className="space-y-2 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{kinds[report.kind]} · {fromSchool ? "من المدرسة" : "من المديرية"}</p>
            <time dateTime={report.created_at} className="text-sm text-muted-foreground">{dateFormat.format(new Date(report.created_at))}</time>
          </div>
          {related && <p className="text-sm text-muted-foreground">بخصوص {kinds[related.kind]} بتاريخ {dateFormat.format(new Date(related.created_at))}</p>}
          {report.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
          {report.kind === "inventory" && <details><summary className="cursor-pointer">عرض أصناف هذا التقرير</summary>
            <InventoryTable items={report.items as InventoryLine[]} />
          </details>}
          <div className="flex flex-wrap gap-2">
            {directorate && <Button variant="outline" size="sm" onClick={() => setPrintReport({ ...report })}>طباعة بترويسة المديرية</Button>}
          {canRespond && <Button variant="outline" size="sm" disabled={busy || pending} onClick={() => {
            setTarget(report);
            setKind(isMessage ? (directorate ? "directorate_message" : "school_message") : (directorate ? "feedback" : "reply"));
            document.getElementById("inventory-report-form")?.scrollIntoView({ block: "center" });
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
        {printReport.kind === "inventory" && <InventoryTable items={printReport.items as InventoryLine[]} />}
      </article>, document.body,
    )}
  </div>;
}
