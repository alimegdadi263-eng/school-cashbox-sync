import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { registerNames } from "@/lib/directorateSupplies";

type DocumentRow = Database["public"]["Functions"]["search_directorate_documents"]["Returns"][number];
type MaterialRow = Pick<Database["public"]["Tables"]["directorate_materials"]["Row"], "id" | "desk" | "register" | "book_no" | "page_no" | "name" | "unit">;
export type DocumentMatch = { id: string; material_id: string; desk: string; register: string; reference?: string };
const labels = { reference: "رقم المستند", page: "رقم الصفحة", material: "اسم المادة" } as const;
type SearchField = keyof typeof labels;
type SearchResult = { term: string; offset: number } & (
  { field: "reference"; rows: DocumentRow[] } | { field: "page" | "material"; rows: MaterialRow[] }
);
const directions: Record<string, string> = { receive: "إدخال", issue: "إخراج", dispose: "إتلاف" };
const pageSize = 25;

export default function DirectorateDocumentSearch({ openDocument }: { openDocument: (match: DocumentMatch) => void }) {
  const [field, setField] = useState<SearchField>("reference");
  const [result, setResult] = useState<SearchResult>();
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function search(searchField: SearchField, term: string, offset = 0) {
    if (busy || !term) return;
    setErrorMessage("");
    setResult(undefined);
    const pageTerm = term.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
    const page = Number(pageTerm);
    if (searchField === "page" && (!/^\d+$/.test(pageTerm) || page < 1 || page > 2147483647)) {
      setErrorMessage("أدخل رقم صفحة صحيحًا.");
      return;
    }
    setBusy(true);
    try {
      if (searchField === "reference") {
        const { data, error } = await supabase.rpc("search_directorate_documents", { p_reference: term, p_offset: offset });
        if (error) throw error;
        setResult({ field: searchField, term, rows: data ?? [], offset });
      } else {
        const query = supabase.from("directorate_materials").select("id,desk,register,book_no,page_no,name,unit");
        const filtered = searchField === "page" ? query.eq("page_no", page) :
          query.ilike("name", "%" + term.replace(/[\\%_]/g, "\\$&") + "%");
        const { data, error } = await filtered.order("desk").order("register").order("book_no").order("page_no").order("id")
          .range(offset, offset + pageSize);
        if (error) throw error;
        setResult({ field: searchField, term, rows: data ?? [], offset });
      }
    } catch { setErrorMessage("تعذر البحث في السجلات. حاول مرة ثانية."); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(field, String(new FormData(event.currentTarget).get("term") ?? "").trim());
  }

  return <details className="rounded-xl border border-[#d8e4db] bg-white p-4">
    <summary className="cursor-pointer font-bold">البحث في سجلات المديرية</summary>
    <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className="text-sm">البحث حسب
        <select className="block h-10 rounded-md border bg-background px-2" value={field} disabled={busy}
          onChange={(event) => { setField(event.target.value as SearchField); setResult(undefined); setErrorMessage(""); }}>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="max-w-full text-sm">{labels[field]}
        <Input key={field} name="term" dir="auto" inputMode={field === "page" ? "numeric" : undefined} maxLength={150} required />
      </label>
      <Button disabled={busy}>{busy ? "جارٍ البحث…" : "بحث"}</Button>
    </form>
    {errorMessage && <p role="alert" className="mt-3 text-sm">{errorMessage}</p>}
    {result && <div className="mt-4 space-y-3">
      {!result.rows.length ? <p role="status">ما في نتائج مطابقة ضمن السجلات المتاحة لحسابك.</p> : result.field === "reference" ?
        <div className="overflow-auto"><table className="stock-register-table w-full text-sm">
          <thead><tr>{["المستند","التاريخ","القسم والسجل","المادة والصفحة","الجهة","الكمية","المستند المرتبط",""].map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>{result.rows.slice(0, pageSize).map((row) => <tr key={row.id}>
            <td>{directions[row.direction] ?? row.direction} <bdi>{row.reference}</bdi></td><td><bdi>{row.posted_on}</bdi></td>
            <td>{row.desk === "custody" ? "العهدة" : "اللوازم"} · {registerNames[row.register] ?? row.register}</td>
            <td>{row.material_name} · صفحة {row.page_no}</td><td>{row.party}</td><td>{row.quantity} {row.unit}</td>
            <td>{row.related_pending ? "بانتظار رقم المستند" : <bdi>{row.related_reference ?? "—"}</bdi>}</td>
            <td><Button size="sm" variant="outline" onClick={() => openDocument(row)}>فتح صفحة المادة</Button></td>
          </tr>)}</tbody>
        </table></div> :
        <div className="overflow-auto"><table className="stock-register-table w-full text-sm">
          <thead><tr>{["القسم والسجل","رقم الصفحة","المادة","الوحدة",""].map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>{result.rows.slice(0, pageSize).map((row) => <tr key={row.id}>
            <td>{row.desk === "custody" ? "العهدة" : "اللوازم"} · {registerNames[row.register] ?? row.register} {row.book_no}</td>
            <td>{row.page_no}</td><td>{row.name}</td><td>{row.unit}</td>
            <td><Button size="sm" variant="outline" onClick={() => openDocument({ ...row, material_id: row.id })}>فتح صفحة المادة</Button></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="flex gap-2">
        {result.offset > 0 && <Button variant="outline" onClick={() => void search(result.field, result.term, result.offset - pageSize)}>السابق</Button>}
        {result.rows.length > pageSize && <Button variant="outline" onClick={() => void search(result.field, result.term, result.offset + pageSize)}>التالي</Button>}
      </div>
    </div>}
  </details>;
}
