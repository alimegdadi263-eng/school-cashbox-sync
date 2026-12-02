import { useState, type FormEvent } from "react";
import PizZip from "pizzip";
import { saveAs } from "file-saver";
import MaterialYearClosing from "@/components/MaterialYearClosing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { InventorySchool } from "@/lib/inventoryExchange";

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;
async function pages<T extends { id: string }>(query: (after?: string) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.at(-1)?.id);
    if (error || !data) throw error ?? new Error("Invalid archive data");
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}

export default function AnnualInventoryArchive({ school, userId, directorate = false }: {
  school?: InventorySchool; userId?: string; directorate?: boolean;
}) {
  const currentYear = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Amman" }).format(new Date()));
  const [year, setYear] = useState(String(currentYear));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !/^20\d{2}$/.test(year) || Number(year) > currentYear) return;
    setBusy(true);
    setStatus("");
    const first = year + "-01-01";
    const next = (Number(year) + 1) + "-01-01";
    const start = first + "T00:00:00+03:00";
    const end = next + "T00:00:00+03:00";
    const cutoff = new Date().toISOString();
    try {
      const reportsPromise = pages((after) => {
        let query = supabase.from("inventory_reports").select("id,school_code,kind,parent_id,note,items,created_at")
          .gte("created_at", start).lt("created_at", end).lte("created_at", cutoff).order("id").limit(200);
        if (school) query = query.eq("school_code", school.code);
        return after ? query.gt("id", after) : query;
      });
      const movementsPromise = directorate ? pages((after) => {
        const query = supabase.from("directorate_movements")
          .select("id,material_id,direction,posted_on,reference,party,quantity,serial_from,serial_to,signed_by,school_code,parent_id,recorded_at")
          .gte("posted_on", first).lt("posted_on", next).lte("recorded_at", cutoff).order("id").limit(200);
        return after ? query.gt("id", after) : query;
      }) : Promise.resolve([]);
      const materialsPromise = directorate ? pages((after) => {
        const query = supabase.from("directorate_materials").select("id,desk,register,page_no,name,unit").order("id").limit(200);
        return after ? query.gt("id", after) : query;
      }) : Promise.resolve([]);
      const schoolsPromise = school ? Promise.resolve([school]) : Promise.resolve(
        supabase.from("inventory_schools").select("code,name").order("code"),
      ).then(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      });
      const [reports, movements, materials, schools] = await Promise.all([
        reportsPromise, movementsPromise, materialsPromise, schoolsPromise,
      ]);
      const archiveName = "inventory-" + year + (school ? "-" + school.code : "");
      const zip = new PizZip();
      const root = zip.folder(archiveName)!;
      const write = (name: string, payload: unknown) => root.file(name, JSON.stringify(payload, null, 2));
      const schoolCodes = new Set([...schools.map((entry) => entry.code), ...reports.map((entry) => entry.school_code)]);
      for (const code of schoolCodes) {
        const folder = "schools/" + code + "/";
        const entries = reports.filter((entry) => entry.school_code === code);
        write(folder + "school.json", schools.find((entry) => entry.code === code) ?? { code });
        write(folder + "inventory-reports.json", entries.filter((entry) => ["inventory", "school_register"].includes(entry.kind)));
        write(folder + "library-registers.json", entries.filter((entry) => entry.kind === "library_register"));
        write(folder + "correspondence.json", entries.filter((entry) => !["inventory", "school_register", "library_register"].includes(entry.kind)));
      }
      if (school && userId) {
        const savedPrefix = "school_inventory_records_" + userId + "_";
        const currentPrefix = "school_inventory_" + userId + "_";
        for (const key of Object.keys(localStorage)) {
          const historical = key.startsWith(savedPrefix);
          if (!historical && !(Number(year) === currentYear && key.startsWith(currentPrefix))) continue;
          const category = key.slice((historical ? savedPrefix : currentPrefix).length);
          if (!/^[a-z_]+$/.test(category)) continue;
          const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
          if (!Array.isArray(data)) throw new Error("Invalid inventory data");
          const selected = historical ? data.filter((record) => typeof record?.savedAt === "string" &&
            (record.savedAt.startsWith(year + "-") || record.savedAt.startsWith(year + "/"))) : data;
          if (selected.length) write("school-local/" + (historical ? "saved-" : "current-") + category + ".json", selected);
        }
      }
      if (directorate) {
        write("directorate/material-pages.json", materials);
        write("directorate/movements.json", movements);
        write("directorate/disposal.json", movements.filter((entry) => entry.direction === "dispose"));
      }
      write("archive.json", { format: 1, year: Number(year), exportedAt: cutoff, schoolCount: schoolCodes.size,
        reportCount: reports.length, movementCount: movements.length, scope: directorate ? "directorate-inventory" : "school-inventory-exchange" });
      saveAs(zip.generate({ type: "blob", compression: "DEFLATE" }), archiveName + ".zip");
      setStatus("تم تجهيز الأرشيف للتنزيل.");
    } catch {
      setStatus("تعذر تجهيز الأرشيف. تحقق من الاتصال والصلاحية وحاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3"><form className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4" onSubmit={download}>
    <label className="block text-sm font-semibold">سنة الأرشيف
      <Input className="mt-1 w-28" type="number" min={2000} max={currentYear} value={year} onChange={(event) => setYear(event.target.value)} required />
    </label>
    <Button disabled={busy}>{busy ? "جارٍ تجهيز الأرشيف…" : "تنزيل الأرشيف السنوي (ZIP)"}</Button>
    {status && <p className="basis-full text-sm" role="status">{status}</p>}
  </form>
  {directorate && <MaterialYearClosing latestYear={currentYear - 1} />}
  </div>;
}
