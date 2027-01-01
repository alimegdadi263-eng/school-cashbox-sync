import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { directorateName, ministryLogo, ministryName } from "@/lib/directorateBrand";
import { ammanDate, registerNames, staffDuties, type Duty } from "@/lib/directorateSupplies";
import StatisticsChart from "@/components/StatisticsChart";

type Desk = "custody" | "supplies";
type Statistic = Database["public"]["Functions"]["list_directorate_material_statistics"]["Returns"][number];
type RegisterGroup = { title: string; rows: Statistic[] };

function groupRegisters(rows: Statistic[], desk: Desk): RegisterGroup[] {
  return Object.entries(registerNames).flatMap(([register, name]) => {
    const materials = rows.filter((row) => row.register === register);
    const books = [...new Set([1, ...materials.map((row) => row.book_no)])].sort((a, b) => a - b);
    const title = register === "furniture" && desk === "custody" ? "سجل أثاث المديرية" : name;
    return books.map((book) => ({
      title: title + " " + book,
      rows: materials.filter((row) => row.book_no === book).sort((a, b) => a.page_no - b.page_no),
    }));
  });
}

function StatisticsTable({ group }: { group: RegisterGroup }) {
  return <table className="stock-register-table w-full text-sm">
    <thead><tr><th>اسم السجل</th><th>اسم المادة</th><th>رقم الصفحة</th><th>الوحدة</th><th>الرصيد</th></tr></thead>
    <tbody>
      {group.rows.map((row) => <tr key={row.material_id}>
        <td>{group.title}</td><td className="text-right">{row.name}</td><td>{row.page_no}</td>
        <td>{row.unit}</td><td className="font-semibold tabular-nums">{row.balance}</td>
      </tr>)}
      {!group.rows.length && <tr><td colSpan={5}>لا توجد مواد مسجّلة في هذا السجل.</td></tr>}
    </tbody>
  </table>;
}

export default function DirectorateStockStatistics({ duty, chartOnly = false }: { duty: Duty; chartOnly?: boolean }) {
  const canChooseDesk = !chartOnly && (duty === "head" || duty === "records");
  const [desk, setDesk] = useState<Desk>(duty === "supplies" ? "supplies" : "custody");
  const [result, setResult] = useState<Statistic[] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [printing, setPrinting] = useState<RegisterGroup[] | null>(null);
  const groups = result ? groupRegisters(result, desk) : [];

  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    void (async () => {
      try {
        const rows: Statistic[] = [];
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await supabase.rpc("list_directorate_material_statistics", { p_desk: desk })
            .order("register").order("book_no").order("page_no").order("material_id").range(offset, offset + 499);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 500) break;
        }
        if (active) setResult(rows);
      } catch {
        if (active) setError("تعذر تحميل إحصائية المواد. حاول مرة أخرى.");
      }
    })();
    return () => { active = false; };
  }, [desk, revision]);

  useEffect(() => {
    if (!printing) return;
    const finished = () => setPrinting(null);
    window.addEventListener("afterprint", finished, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", finished);
    };
  }, [printing]);

  const chart = result && <StatisticsChart title="عدد صفحات المواد حسب السجل" unit="صفحة"
    rows={groups.filter((group) => group.rows.length > 0).map((group) => ({ name: group.title, value: group.rows.length }))} />;

  if (chartOnly) return error ? <p role="alert">{error}</p> : result ? chart : <p role="status">جارٍ تحميل الإحصائيات…</p>;

  return <section className="space-y-4 rounded-xl border bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-lg font-bold"><ClipboardList size={20} /> إحصائية المواد · {staffDuties[desk].title}</h3>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={16} className="ml-1" /> تحديث</Button>
        <Button size="sm" disabled={!result} onClick={() => setPrinting(groups)}><Printer size={16} className="ml-1" /> طباعة كل السجلات</Button>
      </div>
    </div>
    {canChooseDesk && <nav className="flex flex-wrap gap-2" aria-label="قسم المواد">
      {(["custody", "supplies"] as const).map((office) => <Button key={office} variant={desk === office ? "default" : "outline"}
        aria-pressed={desk === office} onClick={() => { if (desk !== office) { setResult(null); setDesk(office); } }}>{staffDuties[office].title}</Button>)}
    </nav>}
    {error ? <p role="alert" className="text-destructive">{error}</p> : !result ? <p role="status">جارٍ تحميل الإحصائية…</p> :
      <>
        {chart}
        <p className="text-sm text-muted-foreground">عدد صفحات المواد المسجّلة {result.length}</p>
        {groups.map((group) => <article key={group.title} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold text-[#173e31]">{group.title} · {group.rows.length} صفحة</h4>
            <Button variant="outline" size="sm" onClick={() => setPrinting([group])}><Printer size={16} className="ml-1" /> طباعة السجل</Button>
          </div>
          <div className="overflow-x-auto"><StatisticsTable group={group} /></div>
        </article>)}
      </>}
    {printing && createPortal(<article id="directorate-print" dir="rtl">
      <header><img src={ministryLogo} alt="شعار الوزارة" /><div><p>{ministryName}</p><h1>{directorateName}</h1><p>قسم اللوازم · {staffDuties[desk].title}</p></div></header>
      <h2>إحصائية المواد</h2><p>تاريخ الكشف {ammanDate()}</p>
      {printing.map((group) => <section key={group.title} className="directorate-inventory-page">
        <h3>{group.title}</h3><StatisticsTable group={group} />
      </section>)}
    </article>, document.body)}
  </section>;
}
