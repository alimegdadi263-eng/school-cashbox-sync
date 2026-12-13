import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { registerNames } from "@/lib/directorateSupplies";

type Transfer = Database["public"]["Functions"]["list_pending_custody_transfers"]["Returns"][number];
type Page = { id: string; book_no: number; page_no: number; register: string };

export default function CustodyTransferInbox({ revision, onReceived }: { revision: number; onReceived: (register: string, book: number, id: string) => void }) {
  const [rows, setRows] = useState<Transfer[]>();
  const [selected, setSelected] = useState<Transfer>();
  const [pages, setPages] = useState<Page[]>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.rpc("list_pending_custody_transfers")).then(({ data, error }) => {
      if (active) {
        if (error) setMessage("تعذر تحميل التحويلات الواردة.");
        else setRows(data ?? []);
      }
    }).catch(() => { if (active) setMessage("تعذر تحميل التحويلات الواردة."); });
    return () => { active = false; };
  }, [revision, reload]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    const query = supabase.from("directorate_materials").select("id,book_no,page_no,register").eq("desk", "custody")
      .eq("name", selected.material_name).eq("unit", selected.unit);
    const compatible = selected.source_register === "licenses" ? query.eq("register", "licenses") : query.neq("register", "licenses");
    void Promise.resolve(compatible.order("register").order("book_no").order("page_no"))
      .then(({ data, error }) => {
        if (active) {
          if (error) setMessage("تعذر تحميل صفحات المادة.");
          else setPages(data ?? []);
        }
      }).catch(() => { if (active) setMessage("تعذر تحميل صفحات المادة."); });
    return () => { active = false; };
  }, [selected, revision, reload]);

  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const data = new FormData(event.currentTarget);
    const page = pages?.find(({ id }) => id === data.get("page"));
    const reference = String(data.get("reference") ?? "").trim();
    if (!page || !reference) { setMessage("حدد صفحة الاستلام ورقم مستند الإدخال."); return; }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.rpc("receive_custody_transfer", {
        p_id: selected.id, p_expected: selected.expected, p_material: page.id, p_reference: reference,
      });
      if (error) {
        setMessage(error.code === "40001" ? "تغيّر التحويل أو استُلم مسبقًا. حدّث القائمة." :
          error.code === "23505" ? "بعض الأرقام التسلسلية مسجّلة مسبقًا في الصفحة المختارة." :
          "تعذر حفظ الاستلام. راجع الصفحة ورقم المستند.");
        return;
      }
      setSelected(undefined);
      setRows((current) => current?.filter(({ id }) => id !== selected.id));
      onReceived(page.register, page.book_no, page.id);
    } catch { setMessage("تعذر تأكيد الاستلام. حدّث الوارد أو أعد المحاولة بنفس البيانات."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-3 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">تحويلات واردة من أمين اللوازم</h3>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => {
        setMessage(""); setSelected(undefined); setReload((current) => current + 1);
      }}>تحديث الوارد</Button>
    </div>
    {message && <p role="status">{message}</p>}
    {rows?.length ? <ul className="divide-y">
      {rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span>{row.material_name} · {row.quantity} {row.unit} · مستند الإخراج <bdi>{row.reference}</bdi> · <bdi>{row.posted_on}</bdi></span>
        <Button size="sm" disabled={busy} onClick={() => {
          if (selected?.id !== row.id) { setPages(undefined); setSelected(row); setMessage(""); }
        }}>اختيار صفحة الاستلام</Button>
      </li>)}
    </ul> : rows && <p>ما في تحويلات بانتظار الاستلام.</p>}
    {selected && <form key={selected.id} className="space-y-3 rounded-lg border p-3" onSubmit={receive}>
      <h4 className="font-semibold">استلام {selected.material_name}</h4>
      {selected.serial_from !== null && <p>التسلسل من <bdi>{selected.serial_from}</bdi> إلى <bdi>{selected.serial_to}</bdi></p>}
      {pages?.length === 0 && <p>أضف صفحة بنفس اسم المادة ووحدتها في سجل العهدة المناسب، ثم اختر التحويل مجددًا.</p>}
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
        <label className="text-sm">السجل والصفحة
          <select name="page" className="block h-10 w-full rounded border bg-background px-2" defaultValue="" required>
            <option value="" disabled>اختر السجل والصفحة</option>
            {pages?.map((page) => <option key={page.id} value={page.id}>{registerNames[page.register]} {page.book_no} · صفحة {page.page_no}</option>)}
          </select>
        </label>
        <label className="text-sm">رقم مستند الإدخال<Input name="reference" dir="auto" maxLength={150} required /></label>
      </fieldset>
      <div className="flex gap-2">
        <Button disabled={busy || !pages?.length}>{busy ? "جارٍ الحفظ…" : "تأكيد الاستلام"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(undefined)}>إلغاء</Button>
      </div>
    </form>}
  </section>;
}
