import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { registerNames } from "@/lib/directorateSupplies";

type Transfer = Database["public"]["Functions"]["list_pending_custody_transfers"]["Returns"][number];
type Page = { id: string; page_no: number };

export default function CustodyTransferInbox({ revision, onReceived }: { revision: number; onReceived: (register: string, book: number, id: string) => void }) {
  const [rows, setRows] = useState<Transfer[]>();
  const [selected, setSelected] = useState<Transfer>();
  const [pages, setPages] = useState<Page[]>();
  const [register, setRegister] = useState("");
  const [books, setBooks] = useState<number[]>();
  const [book, setBook] = useState("");
  const [target, setTarget] = useState("");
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
    if (!selected || !register) return;
    let active = true;
    void Promise.resolve(supabase.rpc("list_directorate_register_books", { p_desk: "custody", p_register: register }))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage("تعذر تحميل أرقام السجل.");
        else setBooks([1, ...(data ?? [])]);
      }).catch(() => { if (active) setMessage("تعذر تحميل أرقام السجل."); });
    return () => { active = false; };
  }, [selected, register, revision, reload]);

  useEffect(() => {
    if (!selected || !register || !book) return;
    let active = true;
    const query = supabase.from("directorate_materials").select("id,page_no").eq("desk", "custody")
      .eq("register", register).eq("book_no", Number(book)).eq("name", selected.material_name).eq("unit", selected.unit);
    void Promise.resolve(query.order("page_no"))
      .then(({ data, error }) => {
        if (active) {
          if (error) setMessage("تعذر تحميل صفحات المادة.");
          else setPages(data ?? []);
        }
      }).catch(() => { if (active) setMessage("تعذر تحميل صفحات المادة."); });
    return () => { active = false; };
  }, [selected, register, book, revision, reload]);

  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const data = new FormData(event.currentTarget);
    const page = pages?.find(({ id }) => id === target);
    const newPage = Number(data.get("newPage"));
    const reference = String(data.get("reference") ?? "").trim();
    if (!register || !books?.includes(Number(book)) || !reference ||
      (target === "new" ? !Number.isSafeInteger(newPage) || newPage < 1 || newPage > 2147483647 : !page)) {
      setMessage("حدد سجل الاستلام ورقم الصفحة ومستند الإدخال.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = page ? await supabase.rpc("receive_custody_transfer", {
        p_id: selected.id, p_expected: selected.expected, p_material: page.id, p_reference: reference,
      }) : await supabase.rpc("receive_custody_transfer_on_new_page", {
        p_id: selected.id, p_expected: selected.expected, p_register: register, p_book: Number(book), p_page: newPage, p_reference: reference,
      });
      const { error } = result;
      if (error) {
        setMessage(error.code === "40001" ? "تغيّر التحويل أو استُلم مسبقًا. حدّث القائمة." :
          error.code === "23505" ? page ? "بعض الأرقام التسلسلية مسجّلة مسبقًا في الصفحة المختارة." :
            "رقم الصفحة مستخدم في السجل المحدد. اختر الصفحة الموجودة إذا كانت لنفس المادة، أو أدخل رقمًا آخر." :
          "تعذر حفظ الاستلام. راجع الصفحة ورقم المستند.");
        return;
      }
      const id = page?.id ?? result.data;
      if (!id) throw new Error("Missing receipt page");
      setSelected(undefined);
      setRows((current) => current?.filter(({ id }) => id !== selected.id));
      onReceived(register, Number(book), id);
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
          if (selected?.id !== row.id) {
            setRegister(""); setBook(""); setTarget(""); setBooks(undefined); setPages(undefined);
            setSelected(row); setMessage("");
          }
        }}>اختيار صفحة الاستلام</Button>
      </li>)}
    </ul> : rows && <p>ما في تحويلات بانتظار الاستلام.</p>}
    {selected && <form key={selected.id} className="space-y-3 rounded-lg border p-3" onSubmit={receive}>
      <h4 className="font-semibold">استلام {selected.material_name}</h4>
      {selected.serial_from !== null && <p>التسلسل من <bdi>{selected.serial_from}</bdi> إلى <bdi>{selected.serial_to}</bdi></p>}
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
        <label className="text-sm">اسم السجل
          <select className="block h-10 w-full rounded border bg-background px-2" value={register} required onChange={(event) => {
            setRegister(event.target.value); setBook(""); setBooks(undefined); setTarget(""); setPages(undefined); setMessage("");
          }}>
            <option value="" disabled>اختر اسم السجل</option>
            {Object.entries(registerNames).filter(([code]) => (code === "licenses") === (selected.source_register === "licenses"))
              .map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">رقم السجل
          <select className="block h-10 w-full rounded border bg-background px-2" value={book} required disabled={!books}
            onChange={(event) => { setBook(event.target.value); setTarget(""); setPages(undefined); setMessage(""); }}>
            <option value="" disabled>اختر رقم السجل</option>
            {books?.map((number) => <option key={number} value={number}>{number}</option>)}
          </select>
        </label>
        <label className="text-sm">صفحة الاستلام
          <select className="block h-10 w-full rounded border bg-background px-2" value={target} required disabled={!pages}
            onChange={(event) => { setTarget(event.target.value); setMessage(""); }}>
            <option value="" disabled>اختر صفحة أو أنشئ صفحة جديدة</option>
            {pages?.map((page) => <option key={page.id} value={page.id}>صفحة {page.page_no}</option>)}
            {pages && <option value="new">إنشاء صفحة جديدة للمادة</option>}
          </select>
        </label>
        {target === "new" && <label className="text-sm">رقم الصفحة الجديدة
          <Input name="newPage" type="number" min={1} max={2147483647} step={1} required />
        </label>}
        <label className="text-sm">رقم مستند الإدخال<Input name="reference" dir="auto" maxLength={150} required /></label>
      </fieldset>
      <div className="flex gap-2">
        <Button disabled={busy || !target}>{busy ? "جارٍ الحفظ…" : "تأكيد الاستلام"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(undefined)}>إلغاء</Button>
      </div>
    </form>}
  </section>;
}
