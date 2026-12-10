import { Fragment, useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { enqueueRegisterPages, flushRegisterPages, hasPendingRegisterPages, type RegisterPage } from "@/lib/schoolRegisterPages";

export function registerLabel(code: string, labels: Record<string, string>) {
  return labels[code] ?? (code.startsWith("custom:") ? code.slice(7) : code);
}

const categoryNames: Record<string, string> = {
  sports: "الرياضة", vocational: "المهني", furniture: "الأثاث", computers: "الحاسوب",
  physics_lab: "الفيزياء", biology_lab: "الأحياء", chemistry_lab: "الكيمياء",
  textbooks: "الكتب المدرسية", other: "مواد أخرى", library: "المكتبة",
};

export function SchoolRegisterSender({ userId, collect }: { userId: string; collect: () => Promise<RegisterPage[]> }) {
  const [message, setMessage] = useState("");
  const [rejected, setRejected] = useState<{ id: string; rejected_at: string | null; rejection_reason: string | null }[]>([]);
  const [reviewError, setReviewError] = useState(false);
  useEffect(() => {
    let active = true;
    const read = () => {
      void Promise.resolve(supabase.from("school_register_submissions").select("id,rejected_at,rejection_reason")
        .eq("sender_id", userId).not("rejected_at", "is", null).order("rejected_at", { ascending: false }).limit(10))
        .then(({ data, error }) => {
          if (!active) return;
          setReviewError(!!error);
          if (!error) setRejected(data ?? []);
        }).catch(() => { if (active) setReviewError(true); });
    };
    read();
    const timer = window.setInterval(read, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [userId]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const retry = () => { void flushRegisterPages(userId).catch(() => {}); };
    retry();
    window.addEventListener("online", retry);
    const timer = window.setInterval(() => { if (hasPendingRegisterPages(userId)) retry(); }, 30000);
    return () => { window.removeEventListener("online", retry); window.clearInterval(timer); };
  }, [userId]);

  async function send(snapshot: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (snapshot) {
        const entries = await collect();
        if (!entries.length && !window.confirm("السجلات الحالية فارغة. هل تريد مزامنة سجل المدرسة الفارغ مع المديرية؟")) return;
        const pages = new Set(entries.map((entry) => entry.category + "/" + entry.page));
        if (pages.size !== entries.length || entries.some((entry) => !Number.isInteger(entry.page) || entry.page < 1)) {
          setMessage("راجع أرقام الصفحات وتأكد من عدم تكرار رقم في نفس السجل.");
          return;
        }
        enqueueRegisterPages(userId, entries, true);
      }
      await flushRegisterPages(userId);
      setMessage(hasPendingRegisterPages(userId) ? "في مواد بانتظار الإرسال. تحقق من الربط والاتصال وأعد المحاولة." :
        "تمت مزامنة الإرساليات. المواد المرسلة تظهر للمديرية بانتظار الاعتماد.");
    } catch {
      setMessage("تعذر تجهيز السجلات. راجع اتصال البرنامج وأرقام الصفحات.");
    } finally { setBusy(false); }
  }

  return <div className="space-y-2 rounded-lg border p-3">
    <h3 className="font-semibold">سجلات المطابقة مع المديرية</h3>
    <p className="text-sm">أرسل سجل المدرسة بعد إدخال المواد. الصفحات الجديدة تُرسل للمديرية عند الاتصال.</p>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void send(true)}>إرسال السجلات الحالية للاعتماد</Button>
      <Button variant="outline" disabled={busy} onClick={() => void send(false)}>إعادة إرسال الصفحات المعلّقة</Button>
    </div>
    {message && <p role="status">{message}</p>}
    {reviewError && <p className="text-sm text-muted-foreground">تعذر تحميل قرارات المديرية.</p>}
    {rejected.length > 0 && <details>
      <summary className="cursor-pointer text-sm font-semibold">الإرساليات المرفوضة من المديرية</summary>
      <ul className="mt-2 space-y-1 text-sm">{rejected.map((entry) => <li key={entry.id}>
        {entry.rejected_at && new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" }).format(new Date(entry.rejected_at))}
        {" · "}{entry.rejection_reason}
      </li>)}</ul>
    </details>}
  </div>;
}

type RegisterDifference = { category: string; page: number; school: RegisterPage | null; directorate: RegisterPage | null };
type Comparison = { has_source: boolean; total: number; rows: RegisterDifference[] };
const comparedFields = { name: "اسم المادة", unit: "الوحدة", balance: "الرصيد", existing: "الموجود" } as const;

type ApprovedPage = RegisterPage & { sourceId: string };

export function PagesTable({ rows, actions }: { rows: RegisterPage[]; actions?: (row: RegisterPage) => React.ReactNode }) {
  return <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
    <thead><tr>{["السجل","رقم الصفحة","المادة","الوحدة","الرصيد","الموجود"].map((name) => <th key={name}>{name}</th>)}
      {actions && <th>الإجراءات</th>}</tr></thead>
    <tbody>{rows.map((row) => <Fragment key={row.category + "/" + row.page}>
      <tr><td>{registerLabel(row.category, categoryNames)}</td>
        <td>{row.page}</td><td>{row.name}</td><td>{row.unit || "—"}</td><td>{row.balance}</td><td>{row.existing}</td>{actions && <td>{actions(row)}</td>}</tr>
      {row.category !== "library" && <tr><td colSpan={actions ? 7 : 6}>
        <details className="space-y-2 text-start">
          <summary className="cursor-pointer font-semibold">حركات الصفحة {row.page} · {row.name}</summary>
          {row.movements?.length ? <table className="stock-register-table w-full text-sm">
            <thead><tr><th rowSpan={2}>التاريخ</th><th rowSpan={2}>رقم المستند</th><th rowSpan={2}>الجهة</th><th colSpan={3}>الكميات</th></tr>
              <tr><th>مستلم</th><th>مصروف</th><th>رصيد</th></tr></thead>
            <tbody>{row.movements.map((move, index) => <tr key={index}>
              <td>{move.date}</td><td>{move.reference}</td><td>{move.party}</td>
              <td>{move.direction === "receive" ? move.quantity : ""}</td>
              <td>{move.direction === "issue" ? move.quantity : ""}</td><td>{move.balance}</td>
            </tr>)}</tbody>
          </table> : <p>{row.movements ? "لا توجد حركات مسجّلة لهذه الصفحة." : "تفاصيل الحركات تحتاج إلى مزامنة الصفحة من المدرسة."}</p>}
        </details>
      </td></tr>}
    </Fragment>)}</tbody>
  </table></div>;
}

export default function SchoolRegisterMatching({ school, name, view, isEducationDirector = false }: { school: string; name: string; view: "incoming" | "approved"; isEducationDirector?: boolean }) {
  const [comparison, setComparison] = useState<Comparison>();
  const [comparisonOffset, setComparisonOffset] = useState(0);
  const [comparing, setComparing] = useState(false);
  const [comparisonError, setComparisonError] = useState(false);
  const [pending, setPending] = useState<{ id: string; snapshot: boolean; entries: RegisterPage[]; created_at: string }[]>([]);
  const [rows, setRows] = useState<ApprovedPage[]>([]);
  const [editing, setEditing] = useState("");
  const [saving, setSaving] = useState(false);
  const [removal, setRemoval] = useState<{ key: string; busy: boolean }>();
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [category, setCategory] = useState("");
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState("");
  const [rejection, setRejection] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState("");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      const [incoming, approved] = await Promise.all([
        view === "incoming" ? supabase.from("school_register_submissions").select("id,snapshot,entries,created_at")
          .eq("school_code", school).is("approved_at", null).is("rejected_at", null).order("created_at").order("id").limit(30) : null,
        view === "approved" ? (() => {
          let query = supabase.from("directorate_school_register").select("material,source_id").eq("school_code", school);
          if (category) query = query.eq("category", category);
          return query.order("category").order("page").range(offset, offset + 99);
        })() : null,
      ]);
      if (!active) return;
      if (incoming?.error || approved?.error) { setStatus("تعذر تحميل سجلات المطابقة."); return; }
      setPending((incoming?.data ?? []).map((item) => ({ ...item, entries: item.entries as RegisterPage[] })));
      setRows((approved?.data ?? []).map((item) => ({ ...(item.material as RegisterPage), sourceId: item.source_id })));
    })().catch(() => { if (active) setStatus("تعذر الاتصال بسجلات المطابقة."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [school, revision, category, offset, view]);

  useEffect(() => {
    if (view !== "approved") return;
    let active = true;
    void Promise.resolve(supabase.rpc("list_custom_approved_register_categories", { p_school: school }))
      .then(({ data }) => { if (active && Array.isArray(data)) setCustomCategories(data); })
      .catch(() => {});
    return () => { active = false; };
  }, [school, revision, view]);

  async function compare(offset = 0) {
    if (comparing) return;
    setComparing(true);
    setComparisonError(false);
    setComparison(undefined);
    try {
      const { data, error } = await supabase.rpc("compare_school_register_pages", { p_school: school, p_offset: offset });
      if (error || !data || typeof data !== "object" || !("rows" in data)) throw error;
      setComparison(data as Comparison);
      setComparisonOffset(offset);
    } catch {
      setComparisonError(true);
    } finally {
      setComparing(false);
    }
  }

  async function editMaterial(event: FormEvent<HTMLFormElement>, original: ApprovedPage) {
    event.preventDefault();
    if (saving) return;
    const values = new FormData(event.currentTarget);
    const { sourceId: _sourceId, ...expected } = original;
    setSaving(true);
    setStatus("");
    try {
      const { error } = await supabase.rpc("edit_education_approved_material", {
        p_school: school, p_category: expected.category, p_page: expected.page, p_expected: expected,
        p_name: String(values.get("name")).trim(), p_unit: String(values.get("unit")).trim(),
        p_balance: Number(values.get("balance")), p_existing: Number(values.get("existing")),
        p_reason: String(values.get("reason")).trim(),
      });
      if (error) throw error;
      setEditing("");
      setComparison(undefined);
      setStatus("تم تعديل نسخة المديرية وحفظ السبب.");
      setRevision((value) => value + 1);
    } catch { setStatus("تعذر تعديل المادة. حدّث السجل إذا تغيّرت الصفحة."); }
    finally { setSaving(false); }
  }

  async function remove(row: ApprovedPage) {
    if (removal?.busy) return;
    const explanation = isEducationDirector ? window.prompt("سبب حذف الصفحة من سجل المديرية")?.trim() : undefined;
    if (isEducationDirector && !explanation) return;
    const key = row.category + "/" + row.page;
    setRemoval({ key, busy: true });
    setStatus("");
    try {
      const { error } = await supabase.rpc("remove_approved_school_register_page", {
        p_school: school, p_category: row.category, p_page: row.page, p_source: row.sourceId, ...(explanation ? { p_reason: explanation } : {}),
      });
      if (error) throw error;
      setComparison(undefined);
      setRows((current) => current.filter((entry) => !(entry.category === row.category && entry.page === row.page)));
      setStatus("تم حذف المادة من سجل المديرية. بقي سجل المدرسة محفوظًا.");
      setRemoval(undefined);
      setRevision((value) => value + 1);
    } catch {
      setStatus("تعذر حذف المادة. حدّث السجل إذا تغيّرت المادة منذ فتح الصفحة.");
      setRemoval({ key, busy: false });
    }
  }

  async function decide(id: string, reject = false) {
    if (approving) return;
    setApproving(id);
    setStatus("");
    try {
      const { error } = reject
        ? await supabase.rpc("reject_school_register_pages", { p_id: id, p_reason: reason.trim() })
        : await supabase.rpc("approve_school_register_pages", { p_id: id });
      if (error) throw error;
      setStatus(reject ? "تم رفض الإرسالية وحفظ السبب للمدرسة." : "تم اعتماد المواد بنفس السجل ورقم الصفحة.");
      setRejection("");
      setReason("");
      setRevision((value) => value + 1);
    } catch { setStatus("تعذر حفظ القرار. حدّث الوارد وتحقق من حالة الإرسالية."); }
    finally { setApproving(""); }
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{view === "incoming" ? "الوارد والاعتماد" : "سجلات المديرية المعتمدة"} — {name}</h3>
      <Button variant="outline" onClick={() => { setStatus(""); setRevision(revision + 1); }}>{view === "incoming" ? "تحديث الوارد" : "تحديث السجلات"}</Button>
    </div>
    {loading && <p role="status">جارٍ التحميل…</p>}
    {status && <p role="status">{status}</p>}
    {view === "incoming" ? <>
    <h4 className="font-semibold">مواد واردة بانتظار الاعتماد</h4>
    {!loading && !pending.length && <p>لا يوجد وارد بانتظار الاعتماد.</p>}
    {pending.map((item) => <article key={item.id} className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="me-auto">{item.snapshot ? "سجلات المدرسة الحالية" : item.entries[0]?.name} · {item.entries.length} مادة · {new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" }).format(new Date(item.created_at))}</span>
        <Button size="sm" variant="outline" onClick={() => setPreview(preview === item.id ? "" : item.id)}>عرض التفاصيل</Button>
        <Button size="sm" disabled={!!approving || loading} onClick={() => void decide(item.id)}>اعتماد في سجل المديرية</Button>
        <Button size="sm" variant="outline" disabled={!!approving || loading} onClick={() => { setRejection(item.id); setReason(""); }}>رفض الاعتماد</Button>
      </div>
      {rejection === item.id && <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) void decide(item.id, true);
      }}>
        <label className="block text-sm">سبب الرفض
          <textarea className="mt-1 block w-full rounded border bg-background p-2" maxLength={500} required
            value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="destructive" size="sm" disabled={!!approving || !reason.trim()}>تأكيد الرفض</Button>
          <Button type="button" variant="outline" size="sm" disabled={!!approving} onClick={() => setRejection("")}>إلغاء</Button>
        </div>
      </form>}
      {preview === item.id && <PagesTable rows={item.entries} />}
    </article>)}
    </> : <>
    <div className="space-y-2 rounded-lg border p-3">
      <Button variant="outline" disabled={comparing} onClick={() => void compare()}>مطابقة المديرية مع المدرسة</Button>
      <p className="text-sm text-muted-foreground">المطابقة حسب سجلات المدرسة المزامنة مع البوابة.</p>
      {comparing && <p role="status">جارٍ فحص جميع سجلات المدرسة…</p>}
      {comparisonError && <p role="status">تعذر إجراء المطابقة. أعد المحاولة.</p>}
      {comparison && (!comparison.has_source
        ? <p role="status">لم تصل سجلات المدرسة بعد. أرسلها من برنامج المدرسة لإجراء المطابقة.</p>
        : <div className="space-y-2">
          <p role="status" className="font-semibold">{comparison.total === 0 ? "مطابق" : "غير مطابق · عدد الصفحات المختلفة " + comparison.total}</p>
          {comparison.rows.length > 0 && <div className="overflow-x-auto">
            <table className="stock-register-table w-full text-sm">
              <thead><tr><th>السجل</th><th>الصفحة</th><th>المادة</th><th>الفرق</th></tr></thead>
              <tbody>{comparison.rows.map(({ category, page, school, directorate }) => <tr key={category + "/" + page}>
                <td>{registerLabel(category, categoryNames)}</td><td>{page}</td><td>{school?.name ?? directorate?.name}</td>
                <td>{!school ? "موجودة عند المديرية فقط" : !directorate ? "موجودة عند المدرسة فقط" :
                  <ul>{(Object.keys(comparedFields) as (keyof typeof comparedFields)[])
                    .filter((field) => school[field] !== directorate[field]).map((field) => <li key={field}>
                      {comparedFields[field]} · المدرسة {school[field] === "" ? "—" : school[field]} · المديرية {directorate[field] === "" ? "—" : directorate[field]}
                    </li>)}</ul>}</td>
              </tr>)}</tbody>
            </table>
          </div>}
          <div className="flex gap-2">
            {comparisonOffset > 0 && <Button variant="outline" onClick={() => void compare(comparisonOffset - 100)}>الفروق السابقة</Button>}
            {comparisonOffset + 100 < comparison.total && <Button variant="outline" onClick={() => void compare(comparisonOffset + 100)}>الفروق التالية</Button>}
          </div>
        </div>)}
    </div>
    <label className="block text-sm">السجل
      <select className="ms-2 rounded border bg-background p-2" value={category} onChange={(event) => {
        setCategory(event.target.value); setOffset(0);
      }}><option value="">جميع السجلات</option>{[...Object.keys(categoryNames), ...customCategories].map((code) => <option key={code} value={code}>{registerLabel(code, categoryNames)}</option>)}</select>
    </label>
    {!loading && (rows.length ? <PagesTable rows={rows} actions={(row) => {
      const key = row.category + "/" + row.page;
      if (editing === key) {
        const original = rows.find((entry) => entry.category === row.category && entry.page === row.page);
        if (original) return <form className="min-w-48 space-y-2" onSubmit={(event) => void editMaterial(event, original)}>
          <label className="block text-sm">اسم المادة<Input name="name" defaultValue={row.name} maxLength={250} required /></label>
          <label className="block text-sm">الوحدة<Input name="unit" defaultValue={row.unit} maxLength={60} /></label>
          <label className="block text-sm">الرصيد<Input name="balance" type="number" min={0} max={1000000000} step="any" defaultValue={row.balance} required /></label>
          <label className="block text-sm">الموجود<Input name="existing" type="number" min={0} max={1000000000} step="any" defaultValue={row.existing} required /></label>
          <label className="block text-sm">سبب التعديل<Input name="reason" maxLength={500} required /></label>
          <div className="flex gap-1"><Button size="sm" disabled={saving}>حفظ</Button>
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditing("")}>إلغاء</Button></div>
        </form>;
      }
      if (removal?.key !== key) return <div className="flex flex-wrap gap-1">
        {isEducationDirector && <Button type="button" size="sm" variant="outline" disabled={saving || removal?.busy}
          onClick={() => { setRemoval(undefined); setEditing(key); }}>تعديل</Button>}
        <Button type="button" size="sm" variant="outline" disabled={saving || removal?.busy}
          onClick={() => { setEditing(""); setRemoval({ key, busy: false }); }}>حذف</Button>
      </div>;
      return <div className="space-y-1 text-sm">
        <p>حذف {row.name} من سجل المديرية؟</p>
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="destructive" disabled={removal.busy} onClick={() => {
            const approved = rows.find((entry) => entry.category === row.category && entry.page === row.page);
            if (approved) void remove(approved);
          }}>تأكيد الحذف</Button>
          <Button type="button" size="sm" variant="outline" disabled={removal.busy} onClick={() => setRemoval(undefined)}>إلغاء</Button>
        </div>
      </div>;
    }} /> : <p>لا توجد مواد معتمدة ضمن هذا الاختيار.</p>)}
    <div className="flex gap-2">
      {offset > 0 && <Button variant="outline" disabled={loading} onClick={() => setOffset(offset - 100)}>السابق</Button>}
      {rows.length === 100 && <Button variant="outline" disabled={loading} onClick={() => setOffset(offset + 100)}>التالي</Button>}
    </div>
    </>}
  </section>;
}
