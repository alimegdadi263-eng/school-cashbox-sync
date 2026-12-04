import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { registerNames } from "@/lib/directorateSupplies";

export type DocumentMatch = Database["public"]["Functions"]["search_directorate_documents"]["Returns"][number];
const directions: Record<string, string> = { receive: "إدخال", issue: "إخراج", dispose: "إتلاف" };
const pageSize = 25;

export default function DirectorateDocumentSearch({ openDocument }: { openDocument: (match: DocumentMatch) => void }) {
  const [result, setResult] = useState<{ term: string; rows: DocumentMatch[]; offset: number }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function search(term: string, offset = 0) {
    if (busy || !term) return;
    setBusy(true);
    setFailed(false);
    setResult(undefined);
    try {
      const { data, error } = await supabase.rpc("search_directorate_documents", { p_reference: term, p_offset: offset });
      if (error) throw error;
      setResult({ term, rows: data ?? [], offset });
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(String(new FormData(event.currentTarget).get("reference") ?? "").trim());
  }

  return <details className="rounded-xl border border-[#d8e4db] bg-white p-4">
    <summary className="cursor-pointer font-bold">بحث برقم المستند</summary>
    <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className="max-w-full text-sm">رقم مستند الإدخال أو الإخراج
        <Input name="reference" dir="auto" placeholder="مثال: OUT-LW-2026-001" maxLength={150} required />
      </label>
      <Button disabled={busy}>{busy ? "جارٍ البحث…" : "بحث"}</Button>
    </form>
    {failed && <p role="alert" className="mt-3 text-sm">تعذر البحث عن المستند. حاول مرة ثانية.</p>}
    {result && <div className="mt-4 space-y-3">
      {!result.rows.length ? <p role="status">ما في مستند مطابق ضمن السجلات اللي عندك صلاحية تشوفها.</p> :
        <div className="overflow-auto"><table className="stock-register-table w-full text-sm">
          <thead><tr>{["المستند","التاريخ","القسم والسجل","المادة والصفحة","الجهة","الكمية","المستند المرتبط",""].map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>{result.rows.slice(0, pageSize).map((row) => <tr key={row.id}>
            <td>{directions[row.direction] ?? row.direction} <bdi>{row.reference}</bdi></td><td><bdi>{row.posted_on}</bdi></td>
            <td>{row.desk === "custody" ? "العهدة" : "اللوازم"} · {registerNames[row.register] ?? row.register}</td>
            <td>{row.material_name} · صفحة {row.page_no}</td><td>{row.party}</td><td>{row.quantity} {row.unit}</td>
            <td>{row.related_pending ? "بانتظار رقم المستند" : <bdi>{row.related_reference ?? "—"}</bdi>}</td>
            <td><Button size="sm" variant="outline" onClick={() => openDocument(row)}>فتح صفحة المادة</Button></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="flex gap-2">
        {result.offset > 0 && <Button variant="outline" onClick={() => void search(result.term, result.offset - pageSize)}>السابق</Button>}
        {result.rows.length > pageSize && <Button variant="outline" onClick={() => void search(result.term, result.offset + pageSize)}>التالي</Button>}
      </div>
    </div>}
  </details>;
}
