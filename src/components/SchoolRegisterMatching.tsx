import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { enqueueRegisterPages, flushRegisterPages, hasPendingRegisterPages, type RegisterPage } from "@/lib/schoolRegisterPages";

const categoryNames: Record<string, string> = {
  sports: "الرياضة", vocational: "المهني", furniture: "الأثاث", computers: "الحاسوب",
  physics_lab: "الفيزياء", biology_lab: "الأحياء", chemistry_lab: "الكيمياء",
  textbooks: "الكتب المدرسية", other: "مواد أخرى", library: "المكتبة",
};

export function SchoolRegisterSender({ userId, collect }: { userId: string; collect: () => Promise<RegisterPage[]> }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const retry = () => { void flushRegisterPages(userId).catch(() => {}); };
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [userId]);

  async function send(snapshot: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (snapshot) {
        const entries = await collect();
        if (!entries.length) { setMessage("ما في مواد جاهزة للإرسال."); return; }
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
  </div>;
}

function PagesTable({ rows }: { rows: RegisterPage[] }) {
  return <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
    <thead><tr>{["السجل","الصفحة","المادة","الوحدة","الرصيد","الموجود"].map((name) => <th key={name}>{name}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.category + "/" + row.page}><td>{categoryNames[row.category] ?? row.category}</td>
      <td>{row.page}</td><td>{row.name}</td><td>{row.unit || "—"}</td><td>{row.balance}</td><td>{row.existing}</td></tr>)}</tbody>
  </table></div>;
}

export default function SchoolRegisterMatching({ school, name }: { school: string; name: string }) {
  const [pending, setPending] = useState<{ id: string; snapshot: boolean; entries: RegisterPage[]; created_at: string }[]>([]);
  const [rows, setRows] = useState<RegisterPage[]>([]);
  const [category, setCategory] = useState("");
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState("");
  const [preview, setPreview] = useState("");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      const [incoming, approved] = await Promise.all([
        supabase.from("school_register_submissions").select("id,snapshot,entries,created_at")
          .eq("school_code", school).is("approved_at", null).order("created_at").order("id").limit(30),
        (() => {
          let query = supabase.from("directorate_school_register").select("material").eq("school_code", school);
          if (category) query = query.eq("category", category);
          return query.order("category").order("page").range(offset, offset + 99);
        })(),
      ]);
      if (!active) return;
      if (incoming.error || approved.error) { setStatus("تعذر تحميل سجلات المطابقة."); return; }
      setPending(incoming.data.map((item) => ({ ...item, entries: item.entries as RegisterPage[] })));
      setRows(approved.data.map((item) => item.material as RegisterPage));
    })().catch(() => { if (active) setStatus("تعذر الاتصال بسجلات المطابقة."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [school, revision, category, offset]);

  async function approve(id: string) {
    if (approving) return;
    setApproving(id);
    setStatus("");
    try {
      const { error } = await supabase.rpc("approve_school_register_pages", { p_id: id });
      if (error) throw error;
      setStatus("تم اعتماد المواد بنفس السجل ورقم الصفحة.");
      setRevision((value) => value + 1);
    } catch { setStatus("تعذر اعتماد الإرسالية."); }
    finally { setApproving(""); }
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">سجلات المطابقة — {name}</h3>
      <Button variant="outline" onClick={() => { setStatus(""); setRevision(revision + 1); }}>تحديث الوارد</Button>
    </div>
    {loading && <p role="status">جارٍ التحميل…</p>}
    {status && <p role="status">{status}</p>}
    <h4 className="font-semibold">مواد واردة بانتظار الاعتماد</h4>
    {!loading && !pending.length && <p>لا يوجد وارد بانتظار الاعتماد.</p>}
    {pending.map((item) => <article key={item.id} className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="me-auto">{item.snapshot ? "سجلات المدرسة الحالية" : item.entries[0]?.name} · {item.entries.length} مادة · {new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" }).format(new Date(item.created_at))}</span>
        <Button size="sm" variant="outline" onClick={() => setPreview(preview === item.id ? "" : item.id)}>عرض التفاصيل</Button>
        <Button size="sm" disabled={!!approving || loading} onClick={() => void approve(item.id)}>اعتماد في سجل المديرية</Button>
      </div>
      {preview === item.id && <PagesTable rows={item.entries} />}
    </article>)}
    <h4 className="font-semibold">مواد مدرسة معتمدة في سجلات المديرية</h4>
    <label className="block text-sm">السجل
      <select className="ms-2 rounded border bg-background p-2" value={category} onChange={(event) => {
        setCategory(event.target.value); setOffset(0);
      }}><option value="">جميع السجلات</option>{Object.entries(categoryNames).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
    </label>
    {!loading && (rows.length ? <PagesTable rows={rows} /> : <p>لا توجد مواد معتمدة ضمن هذا الاختيار.</p>)}
    <div className="flex gap-2">
      {offset > 0 && <Button variant="outline" disabled={loading} onClick={() => setOffset(offset - 100)}>السابق</Button>}
      {rows.length === 100 && <Button variant="outline" disabled={loading} onClick={() => setOffset(offset + 100)}>التالي</Button>}
    </div>
  </section>;
}
