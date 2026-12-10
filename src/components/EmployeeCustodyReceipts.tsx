import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

type Details = { department: string; employee: string; ministryNumber: string; nationalNumber: string; custodian: string };
type Item = { material: string; quantity: number; received: string; withdrawn: string; page: string; notes: string };
type Receipt = { id: string; created_at: string; details: Details; entries: Item[]; revision: number };
const fields = { department: "الإدارة", employee: "اسم المستلم", ministryNumber: "الرقم الوزاري",
  nationalNumber: "الرقم الوطني", custodian: "اسم أمين العهدة" } as const;
const emptyItem: Item = { material: "", quantity: 1, received: "", withdrawn: "", page: "", notes: "" };

export default function EmployeeCustodyReceipts() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [entries, setEntries] = useState<Item[]>([{ ...emptyItem }]);
  const [draft, setDraft] = useState<Receipt | null>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(0);
  const [print, setPrint] = useState<Receipt>();
  const lastAttempt = useRef<{ payload: string; id: string }>();
  const printFinished = useCallback(() => setPrint(undefined), []);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from("directorate_employee_receipts").select("id,created_at,details,entries,revision")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * 30, page * 30 + 29))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setStatus("تعذر تحميل كشوف العهدة الشخصية.");
        else setReceipts(data.map((record) => ({ ...record, details: record.details as Details, entries: record.entries as Item[] })));
      }).catch(() => { if (active) setStatus("تعذر الاتصال بخدمة الكشوف."); });
    return () => { active = false; };
  }, [revision, page]);

  useEffect(() => {
    if (!print) return;
    window.addEventListener("afterprint", printFinished, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", printFinished); };
  }, [print, printFinished]);

  function update(index: number, field: keyof Item, value: string | number) {
    setEntries((current) => current.map((entry, pos) => pos === index ? { ...entry, [field]: value } : entry));
  }

  function openForm(receipt: Receipt | null) {
    setStatus("");
    setEntries(receipt?.entries ?? [{ ...emptyItem }]);
    setDraft(receipt);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const details = Object.fromEntries(Object.keys(fields).map((field) => [field, String(values.get(field) ?? "").trim()])) as Details;
    const rows = entries.map((entry) => ({ ...entry, material: entry.material.trim() }));
    if (!details.employee || rows.some((entry) => !entry.material || !entry.quantity)) return;
    const payload = JSON.stringify([details, rows]);
    const id = draft?.id ?? (lastAttempt.current?.payload === payload ? lastAttempt.current.id : crypto.randomUUID());
    if (!draft) lastAttempt.current = { payload, id };
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_directorate_employee_receipt", {
        p_id: id, p_details: details, p_entries: rows,
        ...(draft ? { p_expected_revision: draft.revision } : {}),
      });
      if (error?.code === "40001") {
        setStatus("تم تعديل الكشف من جلسة أخرى. راجع التعديلات ثم أغلق النموذج وافتح أحدث نسخة من الكشف.");
        setRevision((value) => value + 1);
        return;
      }
      if (error) throw error;
      lastAttempt.current = undefined;
      setStatus(draft ? "تم حفظ تعديلات الكشف." : "تم حفظ الكشف.");
      setDraft(undefined);
      setEntries([{ ...emptyItem }]);
      if (!draft) setPage(0);
      setRevision((value) => value + 1);
    } catch { setStatus("تعذر تأكيد حفظ الكشف. أعد المحاولة بنفس البيانات."); }
    finally { setBusy(false); }
  }

  async function remove(receipt: Receipt) {
    if (busy || draft !== undefined || !window.confirm("هل أنت متأكد من حذف كشف عهدة «" + receipt.details.employee + "»؟")) return;
    setBusy(true);
    setStatus("");
    try {
      const { error } = await supabase.rpc("delete_directorate_employee_receipt", {
        p_id: receipt.id, p_expected_revision: receipt.revision,
      });
      if (error?.code === "40001") {
        setStatus("تم تعديل الكشف من جلسة أخرى. راجع الكشف المحدّث قبل الحذف.");
      } else {
        if (error) throw error;
        setReceipts((current) => current.filter(({ id }) => id !== receipt.id));
        if (page > 0 && receipts.length === 1) setPage(page - 1);
        setStatus("تم حذف كشف العهدة.");
      }
      setRevision((value) => value + 1);
    } catch { setStatus("تعذر تأكيد حذف الكشف. أعد المحاولة."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">كشوف تسليم العهدة للموظفين</h3>
      <Button disabled={busy} onClick={() => draft === undefined ? openForm(null) : setDraft(undefined)}>
        {draft === undefined ? "كشف تسليم جديد" : "إغلاق النموذج"}
      </Button>
    </div>
    <p className="text-sm text-muted-foreground">حفظ الكشف للتوثيق والتوقيع الورقي. العملية لا تُسجّل حركة إخراج من الجرد.</p>
    {status && <p role="status">{status}</p>}
    {draft !== undefined && <form key={draft?.id ?? "new"} className="space-y-3 rounded-lg border p-3" onSubmit={save}>
      {draft && <h4 className="font-semibold">تعديل كشف {draft.details.employee}</h4>}
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        {Object.entries(fields).map(([key, label]) => <label key={key} className="text-sm">{label}
          <Input name={key} defaultValue={draft?.details[key as keyof Details]} maxLength={150} required={key === "employee"} /></label>)}
      </fieldset>
      {entries.map((row, index) => <fieldset key={index} disabled={busy} className="grid items-end gap-2 rounded border p-2 sm:grid-cols-3">
        <legend className="px-2 text-sm">مادة {index + 1}</legend>
        <label className="text-sm">اسم المادة ونوعها<Input value={row.material} maxLength={250} required onChange={(e) => update(index, "material", e.target.value)} /></label>
        <label className="text-sm">الكمية<Input type="number" min="0.001" max="1000000000" step="0.001" value={row.quantity || ""} required onChange={(e) => update(index, "quantity", Number(e.target.value))} /></label>
        <label className="text-sm">تاريخ الاستلام<Input type="date" value={row.received} required onChange={(e) => update(index, "received", e.target.value)} /></label>
        <label className="text-sm">تاريخ السحب<Input type="date" value={row.withdrawn} onChange={(e) => update(index, "withdrawn", e.target.value)} /></label>
        <label className="text-sm">رقم صفحة السجل<Input value={row.page} maxLength={20} onChange={(e) => update(index, "page", e.target.value)} /></label>
        <label className="text-sm">ملاحظات<Input value={row.notes} maxLength={250} onChange={(e) => update(index, "notes", e.target.value)} /></label>
        {entries.length > 1 && <Button size="sm" type="button" variant="outline" onClick={() => setEntries((current) => current.filter((_, pos) => index !== pos))}>إزالة السطر</Button>}
      </fieldset>)}
      <div className="flex gap-2"><Button type="button" variant="outline" disabled={busy || entries.length >= 100} onClick={() => setEntries((current) => [...current, { ...emptyItem }])}>إضافة مادة</Button>
        <Button disabled={busy}>{draft ? "حفظ التعديلات" : "حفظ الكشف"}</Button></div>
    </form>}
    {receipts.length ? <ul className="divide-y rounded-lg border">
      {receipts.map((receipt) => <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <span>{receipt.details.employee} · {receipt.entries.length} مواد · {new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeZone: "Asia/Amman" }).format(new Date(receipt.created_at))}</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || draft !== undefined} onClick={() => openForm(receipt)}>تعديل الكشف</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={busy || draft !== undefined}
            onClick={() => void remove(receipt)}>حذف الكشف</Button>
          <Button size="sm" variant="outline" onClick={() => setPrint(receipt)}>طباعة الكشف للتوقيع</Button>
        </div>
      </li>)}
    </ul> : <p>ما في كشوف محفوظة ضمن هذه الصفحة.</p>}
    <div className="flex gap-2">{page > 0 && <Button variant="outline" onClick={() => setPage(page - 1)}>الأحدث</Button>}
      {receipts.length === 30 && <Button variant="outline" onClick={() => setPage(page + 1)}>الأقدم</Button>}</div>
    {print && createPortal(<article id="directorate-print" dir="rtl">
      <header><div><p>إدارة اللوازم والتزويد</p><p>مديرية اللوازم والنقليات والمستودعات</p>
        <h1>سجل العهدة الثابتة</h1><p>استلام العهدة اللوازمية والتكنولوجية</p></div></header>
      <p>إدارة {print.details.department || "........................"}</p>
      <p>استلمت أنا الموقع أدناه {print.details.employee}</p>
      <p>الرقم الوزاري {print.details.ministryNumber || "........"} · الرقم الوطني {print.details.nationalNumber || "........"}</p>
      <p>من أمين العهدة السيد {print.details.custodian || "........................"} اللوازم المبينة أدناه</p>
      <table className="stock-register-table w-full text-sm"><thead><tr>{["الرقم","اسم المادة ونوعها","الكمية","تاريخ الاستلام","تاريخ السحب","رقم صفحة السجل","ملاحظات"]
        .map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{print.entries.map((row, index) => <tr key={index}><td>{index + 1}</td><td>{row.material}</td><td>{row.quantity}</td>
          <td>{row.received}</td><td>{row.withdrawn}</td><td>{row.page}</td><td>{row.notes}</td></tr>)}</tbody>
      </table>
      <p>اسم المستلم وتوقيعه ....................................................</p>
      <p dir="ltr">Form#QF39-15.rev.C</p>
    </article>, document.body)}
  </section>;
}
