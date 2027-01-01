import { useEffect, useState, type FormEvent } from "react";
import StatisticsChart from "@/components/StatisticsChart";
import { createPortal } from "react-dom";
import WithdrawMessageButton from "@/components/WithdrawMessageButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
import { directorateName, ministryLogo, ministryName } from "@/lib/directorateBrand";

type Rpc = Database["public"]["Functions"];
type School = Rpc["education_school_overview"]["Returns"][number];
type Statistic = Rpc["education_material_statistics"]["Returns"][number];
type Circular = Tables<"education_circulars">;
type Delivery = Tables<"education_circular_deliveries">;
type Audit = Tables<"education_director_audit">;
const date = new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });
const dateLabel = (value: string | null) => value ? date.format(new Date(value)) : "—";
const reportHeaders = ["المدرسة", "المادة", "الوحدة", "الموجود حسب السجل", "الاحتياج المبلّغ", "الفائض المبلّغ"];
const filters = {
  all: { label: "جميع المدارس", matches: (_school: School) => true },
  started: { label: "لها بيانات مزامنة", matches: (school: School) => !!school.last_sync },
  waiting: { label: "بانتظار أول مزامنة", matches: (school: School) => !school.last_sync },
  statistics: { label: "أرسلت إحصائية جرد", matches: (school: School) => school.statistics > 0 },
  pending: { label: "لها مواد بانتظار الاعتماد", matches: (school: School) => school.pending > 0 },
};
type Filter = keyof typeof filters;
const chartColors = { started: "#24654f", waiting: "#9a6619", statistics: "#286b86", pending: "#745281" };

function MaterialsTable({ rows }: { rows: Statistic[] }) {
  return <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
    <thead><tr>{reportHeaders.map((label) => <th key={label}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={JSON.stringify([row.school,row.material,row.unit])}>
      {[row.name,row.material,row.unit,row.existing,row.needed,row.surplus].map((value,index) =>
        <td key={index}>{value === null || value === "" ? "—" : value}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

export default function EducationDirector({ openSchool }: { openSchool: (school: string) => void }) {
  const [tab, setTab] = useState<"schools" | "circulars" | "materials" | "audit">("schools");
  const [schools, setSchools] = useState<School[]>();
  const [filter, setFilter] = useState<Filter>("all");
  const [lookup, setLookup] = useState("");
  const [matches, setMatches] = useState<Record<string, string>>({});
  const [comparing, setComparing] = useState("");
  const [circulars, setCirculars] = useState<Circular[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [audits, setAudits] = useState<Audit[]>([]);
  const [removingAudit, setRemovingAudit] = useState<number>();
  const [target, setTarget] = useState<"all" | "selected">("all");
  const [chosen, setChosen] = useState<string[]>([]);
  const [selectedCircular, setSelectedCircular] = useState("");
  const [message, setMessage] = useState("");
  const [formId, setFormId] = useState<string>();
  const [statistics, setStatistics] = useState<{ search: string; rows: Statistic[] }>();
  const [print, setPrint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.rpc("education_school_overview"))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage("تعذر تحميل متابعة المدارس.");
        else setSchools(data ?? []);
      }).catch(() => { if (active) setMessage("تعذر تحميل متابعة المدارس."); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    let active = true;
    setMessage("");
    if (tab === "circulars") void (async () => {
      try {
        const { data, error } = await supabase.from("education_circulars").select("*").order("created_at", { ascending: false }).limit(30);
        if (error) throw error;
        if (active) setCirculars(data ?? []);
      } catch { if (active) setMessage("تعذر تحميل التعاميم."); }
    })();
    if (tab === "audit") void Promise.resolve(supabase.from("education_director_audit").select("*")
      .order("created_at", { ascending: false }).limit(100)).then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage("تعذر تحميل سجل القرارات.");
      else setAudits(data ?? []);
    }).catch(() => { if (active) setMessage("تعذر تحميل سجل القرارات."); });
    return () => { active = false; };
  }, [tab, revision]);

  async function removeAudit(row: Audit) {
    if (removingAudit !== undefined || !window.confirm("هل أنت متأكد من إزالة «" + row.action + "» من سجل التعديلات المعروض؟")) return;
    setRemovingAudit(row.id);
    setMessage("");
    try {
      const { error } = await supabase.rpc("hide_education_director_audit_entry", { p_id: row.id });
      if (error) throw error;
      setAudits((current) => current.filter((entry) => entry.id !== row.id));
      setMessage("تمت إزالة البند من سجل التعديلات المعروض.");
      setRevision((current) => current + 1);
    } catch { setMessage("تعذرت إزالة البند من سجل التعديلات."); }
    finally { setRemovingAudit(undefined); }
  }

  useEffect(() => {
    if (tab !== "circulars" || !selectedCircular) return;
    let active = true;
    setDeliveries([]);
    void Promise.resolve(supabase.from("education_circular_deliveries").select("*").eq("circular_id", selectedCircular))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage("تعذر تحميل حالة قراءة التعميم.");
        else setDeliveries(data ?? []);
      }).catch(() => { if (active) setMessage("تعذر تحميل حالة قراءة التعميم."); });
    return () => { active = false; };
  }, [tab, selectedCircular, revision]);

  useEffect(() => {
    if (!print) return;
    const done = () => setPrint(false);
    window.addEventListener("afterprint", done);
    const timer = window.setTimeout(() => window.print(), 60);
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", done); };
  }, [print]);

  async function compare(school: string) {
    if (comparing) return;
    setComparing(school);
    try {
      const { data, error } = await supabase.rpc("compare_school_register_pages", { p_school: school });
      if (error || !data || typeof data !== "object" || !("total" in data)) throw error;
      setMatches((prior) => ({ ...prior, [school]: !data.has_source ? "بانتظار المزامنة" :
        data.total === 0 ? "مطابق" : "غير مطابق · " + data.total + " فرق" }));
    } catch {
      setMatches((prior) => ({ ...prior, [school]: "تعذر إجراء المطابقة" }));
    } finally { setComparing(""); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !schools?.length || (target === "selected" && !chosen.length)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const id = formId ?? crypto.randomUUID();
    setFormId(id);
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.rpc("send_education_circular", {
        p_id: id, p_title: String(fields.get("title")), p_body: String(fields.get("body")),
        ...(target === "selected" ? { p_schools: chosen } : {}),
      });
      if (error) throw error;
      form.reset();
      setChosen([]);
      setFormId(undefined);
      setSelectedCircular(id);
      setRevision((value) => value + 1);
    } catch { setMessage("تعذر التأكد من الإرسال. أعد المحاولة بنفس النص والمدارس."); }
    finally { setBusy(false); }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const query = String(new FormData(event.currentTarget).get("material")).trim();
    if (query.length < 2) return;
    setBusy(true);
    setMessage("");
    setStatistics(undefined);
    try {
      const { data, error } = await supabase.rpc("education_material_statistics", { p_search: query });
      if (error) throw error;
      setStatistics({ search: query, rows: data ?? [] });
    } catch { setMessage("تعذر تحميل إحصائية المادة."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-5 rounded-xl border bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">لوحة مدير التربية والتعليم</h2>
      <Button variant="outline" onClick={() => { setMatches({}); setRevision((value) => value + 1); }}>تحديث</Button>
    </div>
    <nav aria-label="أقسام لوحة مدير التربية" className="flex flex-wrap gap-2">
      {([["schools","متابعة المدارس"],["circulars","التعاميم"],["materials","الاحتياج والفائض"],["audit","سجل التعديلات"]] as const)
        .map(([value,label]) => <Button key={value} variant={tab === value ? "default" : "outline"} aria-pressed={tab === value}
          disabled={busy} onClick={() => setTab(value)}>{label}</Button>)}
    </nav>
    {message && <p role="alert">{message}</p>}
    {tab === "schools" && (schools ? <>
      <StatisticsChart title="إحصائيات متابعة المدارس" unit="مدرسة" rows={[
        { name: "بانتظار أول مزامنة", value: schools.filter((school) => !school.last_sync).length },
        { name: "لها مزامنة وبانتظار الاعتماد", value: schools.filter((school) => !!school.last_sync && school.pending > 0).length },
        { name: "لها مزامنة دون طلبات معلقة", value: schools.filter((school) => !!school.last_sync && school.pending === 0).length },
      ]} />
      <Button variant={filter === "all" ? "default" : "outline"} aria-pressed={filter === "all"}
        onClick={() => setFilter("all")}>جميع المدارس · {schools.length}</Button>
      <figure aria-label="مخطط متابعة المدارس" className="space-y-4 rounded-xl border bg-[#f5f8f5] p-4">
        <figcaption className="font-bold">متابعة المدارس بالأرقام</figcaption>
        {(Object.keys(chartColors) as (keyof typeof chartColors)[]).map((value) => {
          const count = schools.filter(filters[value].matches).length;
          const percent = schools.length ? (count / schools.length) * 100 : 0;
          return <button key={value} type="button" onClick={() => setFilter(value)}
            aria-pressed={filter === value} className="block w-full space-y-1 rounded p-1 text-start focus-visible:outline focus-visible:outline-2">
            <span className="flex justify-between gap-2 text-sm"><span>{filters[value].label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{count} من {schools.length}</span></span>
            <span className="block h-3 overflow-hidden rounded-full bg-[#dce8e0]" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: percent + "%", backgroundColor: chartColors[value] }} />
            </span>
          </button>;
        })}
      </figure>
      <label className="block max-w-sm text-sm">البحث عن مدرسة<Input value={lookup} onChange={(event) => setLookup(event.target.value)} /></label>
      <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
        <thead><tr>{["المدرسة","آخر مزامنة","إحصائيات الجرد","بانتظار الاعتماد","المطابقة","الإجراءات"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{schools.filter((school) => filters[filter].matches(school) && (school.name + " " + school.code).includes(lookup.trim())).map((school) =>
          <tr key={school.code}><td>{school.name}</td><td>{dateLabel(school.last_sync)}</td><td>{school.statistics}</td><td>{school.pending}</td>
            <td>{matches[school.code] ?? (school.last_sync ? "جاهزة للفحص" : "بانتظار المزامنة")}</td>
            <td><div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" disabled={!!comparing || !school.last_sync} onClick={() => void compare(school.code)}>
                {comparing === school.code ? "جارٍ الفحص…" : "فحص المطابقة"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => openSchool(school.code)}>فتح السجلات</Button>
            </div></td>
          </tr>)}</tbody>
      </table></div>
    </> : <p role="status">جارٍ تحميل المدارس…</p>)}
    {tab === "circulars" && <>
      <form onSubmit={(event) => void send(event)} className="space-y-3 rounded-lg border p-4" onChange={() => setFormId(undefined)}>
        <fieldset disabled={busy} className="space-y-3">
          <legend className="font-semibold">إرسال تعميم</legend>
          <label className="block text-sm">عنوان التعميم<Input name="title" maxLength={160} required /></label>
          <label className="block text-sm">نص التعميم<Textarea name="body" maxLength={3800} required /></label>
          <label className="block text-sm">المدارس المستلمة
            <select className="ms-2 rounded border p-2" value={target} onChange={(event) => setTarget(event.target.value === "all" ? "all" : "selected")}>
              <option value="all">جميع المدارس</option><option value="selected">مدارس محددة</option>
            </select>
          </label>
          {target === "selected" && <div className="grid max-h-56 gap-2 overflow-auto rounded border p-3 sm:grid-cols-2">
            {schools?.map((school) => <label key={school.code} className="flex gap-2 text-sm"><input type="checkbox"
              checked={chosen.includes(school.code)} onChange={(event) => setChosen((codes) =>
                event.target.checked ? [...codes, school.code] : codes.filter((code) => code !== school.code))} />{school.name}</label>)}
          </div>}
          <Button disabled={!schools?.length || (target === "selected" && !chosen.length)}>
            {busy ? "جارٍ الإرسال…" : "إرسال التعميم"}
          </Button>
        </fieldset>
      </form>
      <label className="block text-sm">متابعة القراءة<select className="ms-2 max-w-full rounded border p-2"
        value={selectedCircular} onChange={(event) => setSelectedCircular(event.target.value)}>
        <option value="">اختر تعميمًا</option>{circulars.map((entry) => <option key={entry.id} value={entry.id}>{entry.title} · {dateLabel(entry.created_at)}</option>)}
      </select></label>
      {circulars.some((entry) => entry.id === selectedCircular) && <WithdrawMessageButton key={selectedCircular} id={selectedCircular} circular
        onWithdrawn={() => {
          setCirculars((current) => current.filter((entry) => entry.id !== selectedCircular));
          setSelectedCircular("");
          setDeliveries([]);
          setRevision((value) => value + 1);
        }} />}
      {!!deliveries.length && <><p className="text-sm">أكدت القراءة {deliveries.filter((entry) => !!entry.read_at).length} من {deliveries.length} مدرسة</p>
        <ul className="grid gap-2 sm:grid-cols-2">{deliveries.map((entry) => <li key={entry.school_code} className="rounded border p-2 text-sm">
          {schools?.find((school) => school.code === entry.school_code)?.name ?? entry.school_code} · {entry.read_at ? dateLabel(entry.read_at) : "بانتظار تأكيد القراءة"}
        </li>)}</ul></>}
    </>}
    {tab === "materials" && <>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void search(event)}>
        <label className="text-sm">اسم المادة أو جزء منه<Input name="material" minLength={2} maxLength={250} required /></label>
        <Button disabled={busy}>{busy ? "جارٍ البحث…" : "عرض الإحصائية"}</Button>
      </form>
      {statistics && (statistics.rows.length ? <>
        <p className="text-sm text-muted-foreground">الشرطة تعني أن المدرسة لم تبلّغ قيمة، ويظهر كل اسم ووحدة كما سُجّلا لدى المدرسة.</p>
        <Button variant="outline" onClick={() => setPrint(true)}>طباعة بترويسة المديرية</Button>
        {statistics.rows.length === 1000 && <p className="text-sm">تُعرض أول 1000 نتيجة. اكتب اسمًا أدق لتضييق البحث.</p>}
        <MaterialsTable rows={statistics.rows} />
      </> : <p>لا توجد نتائج لهذا البحث.</p>)}
    </>}
    {tab === "audit" && <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
      <thead><tr>{["التاريخ","الحساب","العملية","المرجع","السبب","الإجراءات"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{audits.map((row) => <tr key={row.id}><td>{dateLabel(row.created_at)}</td><td><bdi>{row.actor}</bdi></td>
        <td>{row.action}</td><td>{row.target}</td><td>{row.reason}</td><td>
          <Button size="sm" variant="outline" className="text-destructive" disabled={removingAudit !== undefined} onClick={() => void removeAudit(row)}>
            {removingAudit === row.id ? "جارٍ الحذف…" : "حذف من العرض"}
          </Button>
        </td></tr>)}</tbody>
    </table>{!audits.length && <p className="mt-3 text-sm">لا توجد تعديلات مسجّلة بعد.</p>}</div>}
    {print && statistics && createPortal(<article id="directorate-print" dir="rtl">
      <header><img src={ministryLogo} alt="شعار الوزارة" /><div><p>{ministryName}</p><h1>{directorateName}</h1></div></header>
      <h2>إحصائية الاحتياج والفائض · {statistics.search}</h2><MaterialsTable rows={statistics.rows} />
    </article>, document.body)}
  </section>;
}
