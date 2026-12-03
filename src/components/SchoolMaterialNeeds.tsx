import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export default function SchoolMaterialNeeds({ school }: { school: string }) {
  const [rows, setRows] = useState<Tables<"school_material_needs">[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState({ material: "", unit: "", needed: 0, surplus: 0 });
  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from("school_material_needs").select("*").eq("school_code", school).order("material").limit(250))
      .then(({ data, error }) => { if (active && !error) setRows(data ?? []); }).catch(() => {});
    return () => { active = false; };
  }, [school, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !draft.material.trim() || !draft.unit.trim()) return;
    if (draft.needed === 0 && draft.surplus === 0 &&
      !window.confirm("إزالة بلاغ الاحتياج والفائض لهذه المادة؟")) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_school_material_need", {
        p_material: draft.material, p_unit: draft.unit, p_needed: draft.needed, p_surplus: draft.surplus,
      });
      if (error) throw error;
      setRevision((value) => value + 1);
      setNotice("تم تحديث بلاغ المادة لدى المديرية.");
      setDraft({ material: "", unit: "", needed: 0, surplus: 0 });
    } catch { setNotice("تعذر تحديث البلاغ. حاول مرة ثانية."); }
    finally { setBusy(false); }
  }
  return <details className="rounded-lg border bg-white p-4">
    <summary className="cursor-pointer font-semibold">بلاغ الاحتياج والفائض</summary>
    <form className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => void save(event)}>
      <label className="text-sm">اسم المادة<Input required maxLength={250} value={draft.material}
        onChange={(event) => setDraft({ ...draft, material: event.target.value })} /></label>
      <label className="text-sm">الوحدة<Input required maxLength={60} value={draft.unit}
        onChange={(event) => setDraft({ ...draft, unit: event.target.value })} /></label>
      <label className="text-sm">الاحتياج<Input type="number" min={0} max={1000000000} step={0.001} required
        value={draft.needed} onChange={(event) => setDraft({ ...draft, needed: +event.target.value })} /></label>
      <label className="text-sm">الفائض<Input type="number" min={0} max={1000000000} step={0.001} required
        value={draft.surplus} onChange={(event) => setDraft({ ...draft, surplus: +event.target.value })} /></label>
      <Button disabled={busy}>إرسال للمديرية</Button>
    </form>
    {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
    {!!rows.length && <ul className="mt-3 space-y-1">{rows.map((row) => <li key={JSON.stringify([row.material,row.unit])} className="flex flex-wrap items-center gap-2 text-sm">
      <Button variant="outline" size="sm" onClick={() => setDraft(row)}>تعديل</Button>
      {row.material} · {row.unit} · الاحتياج {row.needed} · الفائض {row.surplus}
    </li>)}</ul>}
  </details>;
}
