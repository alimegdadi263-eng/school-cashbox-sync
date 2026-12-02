import { useState, type FormEvent } from "react";
import PizZip from "pizzip";
import { saveAs } from "file-saver";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export type MaterialArchivePlan = { summary: Record<string, unknown>; report_ids: string[] };

export default function MaterialYearClosing({ latestYear }: { latestYear: number }) {
  const [year, setYear] = useState(String(latestYear));
  const [ready, setReady] = useState<{ year: number; plan: MaterialArchivePlan }>();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function verify(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setReady(undefined);
    setConfirm("");
    if (!file) return;
    setBusy(true);
    setStatus("");
    try {
      const expected = "inventory-" + year + "/";
      const zip = new PizZip(await file.arrayBuffer(), { checkCRC32: true });
      const manifestFile = zip.file(expected + "archive.json");
      if (!manifestFile) throw new Error("archive");
      const manifest = JSON.parse(manifestFile.asText());
      if (manifest.scope !== "directorate-inventory" || manifest.year !== Number(year)) throw new Error("archive");
      const result = await supabase.rpc("prepare_material_archive_cleanup", { p_year: Number(year) });
      if (result.error) throw result.error;
      const plan = result.data as MaterialArchivePlan;
      const archived = new Set<string>();
      for (const path of Object.keys(zip.files)) {
        if (!path.startsWith(expected + "schools/") || !/\/(inventory-reports|library-registers)\.json$/.test(path)) continue;
        const rows = JSON.parse(zip.file(path)!.asText());
        for (const row of rows) if (typeof row?.id === "string") archived.add(row.id);
      }
      if (!plan.report_ids.every((id) => archived.has(id))) {
        setStatus("الأرشيف لا يحتوي كل التقارير المرشحة للحذف. نزّل أرشيف السنة من جديد.");
        return;
      }
      setReady({ year: Number(year), plan });
      setStatus("الأرشيف قابل للفتح، وكل التقارير المرشحة موجودة فيه.");
    } catch {
      setStatus("تعذر التحقق. اختر أرشيف ZIP للمديرية لنفس السنة المنتهية.");
    } finally { setBusy(false); }
  }

  async function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy || confirm !== String(ready.year)) return;
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.rpc("close_material_archive_year", {
        p_year: ready.year, p_report_ids: ready.plan.report_ids,
      });
      if (error) throw error;
      setStatus("خُزّنت خلاصة الإقفال. عدد التقارير التاريخية المحذوفة " + data + ".");
      setReady(undefined);
      setConfirm("");
    } catch {
      setStatus("تعذر إقفال السنة. حمّل أرشيفًا حديثًا وأعد التحقق.");
    } finally { setBusy(false); }
  }

  async function downloadSummary() {
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.from("directorate_material_year_summaries")
        .select("summary").eq("archive_year", Number(year)).maybeSingle();
      if (error) throw error;
      if (!data) { setStatus("خلاصة هذه السنة لسه ما انحفظت."); return; }
      saveAs(new Blob([JSON.stringify(data.summary, null, 2)], { type: "application/json" }), "materials-summary-" + year + ".json");
    } catch { setStatus("تعذر تنزيل خلاصة السنة."); }
    finally { setBusy(false); }
  }

  return <details className="space-y-3 rounded-xl border bg-white p-4">
    <summary className="cursor-pointer font-bold">إقفال سنة المواد</summary>
    <p className="text-sm text-muted-foreground">يُحذف من السحابة تاريخ التقارير الزائدة المؤرشفة لهذه السنة. تبقى آخر النسخ، سجلات المواد والحركات، والأرصدة الحالية.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm">السنة المنتهية<Input type="number" min={2000} max={latestYear} value={year} disabled={busy} onChange={(event) => {
        setYear(event.target.value); setReady(undefined); setConfirm(""); setStatus("");
      }} /></label>
      <Button variant="outline" disabled={busy} onClick={() => void downloadSummary()}>تنزيل الخلاصة المحفوظة</Button>
    </div>
    <label className="block text-sm">اختر أرشيف المديرية المحفوظ للتحقق منه
      <Input key={year} type="file" accept=".zip,application/zip" disabled={busy || !/^20\d{2}$/.test(year) || Number(year) > latestYear}
        onChange={(event) => void verify(event)} />
    </label>
    {ready && <form onSubmit={close} className="space-y-3 rounded-lg border border-destructive/30 p-3">
      <p>عدد التقارير التاريخية المرشحة للحذف نهائيًا {ready.plan.report_ids.length}.</p>
      <Button type="button" variant="outline" onClick={() =>
        saveAs(new Blob([JSON.stringify(ready.plan.summary, null, 2)], { type: "application/json" }), "materials-summary-preview-" + ready.year + ".json")
      }>تنزيل معاينة الخلاصة</Button>
      <label className="block text-sm">اكتب {ready.year} لتأكيد حفظ الخلاصة وتنظيف هذه السنة
        <Input className="max-w-44" value={confirm} onChange={(event) => setConfirm(event.target.value)} disabled={busy} />
      </label>
      <Button variant="destructive" disabled={busy || confirm !== String(ready.year)}>تأكيد إقفال سنة المواد</Button>
    </form>}
    {status && <p role="status">{status}</p>}
  </details>;
}
