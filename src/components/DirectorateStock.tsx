import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, ClipboardList, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import CustodyTransferInbox from "@/components/CustodyTransferInbox";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { directorateName, ministryLogo, ministryName } from "@/lib/directorateBrand";
import { ammanDate, registerNames, staffDuties, type Duty, type Material, type Movement, type Register } from "@/lib/directorateSupplies";
import type { InventorySchool } from "@/lib/inventoryExchange";

const selectStyle = "h-10 w-full rounded-md border border-input bg-white px-2";
const registers = Object.keys(registerNames) as Register[];
const movementNames = { receive: "استلام", issue: "إخراج", dispose: "إتلاف" };
const custodyTransferParty = "عهدة المديرية — بانتظار تحديد الصفحة";
const documentLabels = {
  receive: "رقم مستند الإدخال",
  issue: "رقم مستند الإخراج",
  dispose: "رقم محضر الإتلاف",
};
type TransferTarget = { id: string; name: string; unit: string; page_no: number; book_no: number };
type Options = { schools: InventorySchool[]; custody: TransferTarget[] };
type MovementDraft = Database["public"]["Functions"]["post_directorate_movement"]["Args"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm"><span>{label}</span>{children}</label>;
}

function RegisterTable({ material, movements, actions }: {
  material: Material; movements: Movement[]; actions?: (entry: Movement) => ReactNode;
}) {
  if (material.register === "licenses") {
    return <table className="stock-register-table w-full text-sm">
      <thead>
        <tr><th colSpan={7} scope="colgroup">الاستلام</th><th colSpan={7} scope="colgroup">الإخراج</th>{actions && <th rowSpan={2}>الإجراءات</th>}</tr>
        <tr>{["الجهة المسلّمة", "الجهة المستلمة"].map((party) =>
          ["التاريخ", party, "بناءً على", "التسلسل من", "التسلسل إلى", "العدد", "التوقيع"]
            .map((label) => <th key={party + label} scope="col">{label}</th>))}</tr>
      </thead>
      <tbody>{movements.map((entry) => {
        const values = [entry.posted_on, entry.party, entry.reference, entry.serial_from, entry.serial_to, entry.quantity, entry.signed_by];
        const cells = entry.direction === "receive" ? [...values, ...Array(7).fill(null)] : [...Array(7).fill(null), ...values];
        return <tr key={entry.id}>{cells.map((value, index) => <td key={index}>{value ?? ""}</td>)}{actions && <td>{actions(entry)}</td>}</tr>;
      })}</tbody>
    </table>;
  }

  let balance = 0;
  return <table className="stock-register-table w-full text-sm">
    <thead>
      <tr><th rowSpan={2}>التاريخ</th><th rowSpan={2}>نوع المستند ورقمه</th>
        <th rowSpan={2}>الجهة المسلّمة أو المستلمة</th><th colSpan={3} scope="colgroup">الكميات</th>{actions && <th rowSpan={2}>الإجراءات</th>}</tr>
      <tr><th scope="col">المستلمة</th><th scope="col">المصروفة</th><th scope="col">الرصيد</th></tr>
    </thead>
    <tbody>{movements.map((entry) => {
      const received = entry.direction === "receive";
      balance += Math.round(entry.quantity * 1000) * (received ? 1 : -1);
      return <tr key={entry.id}><td>{entry.posted_on}</td><td>{entry.reference !== "رصيد افتتاحي" && <span className="block text-xs">{documentLabels[entry.direction]}</span>}{entry.custody_document_pending ? <span className="font-semibold text-amber-800">بانتظار رقم المستند</span> : entry.reference}</td>
        <td>{entry.party === custodyTransferParty ? "عهدة المديرية" : entry.party}{entry.direction === "dispose" ? " (إتلاف)" : ""}</td><td>{received ? entry.quantity : ""}</td>
        <td>{received ? "" : entry.quantity}</td><td>{balance / 1000}</td>{actions && <td>{actions(entry)}</td>}</tr>;
    })}</tbody>
  </table>;
}

async function loadMovements(materialId: string, disposalOnly: boolean) {
  const all: Movement[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = supabase.from("directorate_movements").select("*");
    if (disposalOnly) query = query.eq("direction", "dispose");
    else query = query.eq("material_id", materialId);
    const { data, error } = await query.order("recorded_at").order("id").range(offset, offset + 499);
    if (error) throw error;
    all.push(...data);
    if (data.length < 500) return all;
  }
}

export default function DirectorateStock({ duty, desk, isEducationDirector = false, initialDocument }: {
  duty: Duty; desk: Material["desk"]; isEducationDirector?: boolean; initialDocument?: { register: string; material_id: string; reference?: string };
}) {
  const [register, setRegister] = useState<Register>(initialDocument?.register ?? "furniture");
  const [book, setBook] = useState(1);
  const [books, setBooks] = useState<number[]>([]);
  const pendingDocument = useRef(initialDocument?.material_id);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialId, setMaterialId] = useState(initialDocument?.material_id ?? "");
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [options, setOptions] = useState<Options>({ schools: [], custody: [] });
  const [disposals, setDisposals] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [print, setPrint] = useState(false);
  const [correction, setCorrection] = useState<{ id: string; remove: boolean }>();
  const [documentRow, setDocumentRow] = useState<Movement>();
  const [pageAction, setPageAction] = useState<"edit" | "delete">();
  const canWrite = duty === desk || duty === "head";
  const pages = materials.filter((entry) => entry.desk === desk && entry.register === register && (entry.book_no ?? 1) === book);
  const material = pages.find((entry) => entry.id === materialId) ?? pages[0];
  const selectedId = material?.id;

  useEffect(() => {
    let active = true;
    let query = supabase.from("directorate_materials").select("*").eq("desk", desk);
    if (!disposals) query = query.eq("register", register);
    void (async () => {
      try {
        const rows: Material[] = [];
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await query.order("page_no").order("id").range(offset, offset + 499);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 500) break;
        }
        if (!active) return;
        setMaterials(rows);
        const document = rows.find((entry) => entry.id === pendingDocument.current);
        if (document) {
          setBook(document.book_no ?? 1);
          setMaterialId(document.id);
          pendingDocument.current = undefined;
        }
      } catch {
        if (active) setLoadError("تعذر تحميل صفحات السجل.");
      }
    })();
    return () => { active = false; };
  }, [desk, register, disposals, revision]);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.rpc("list_directorate_register_books", { p_desk: desk, p_register: register }))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setLoadError("تعذر تحميل السجلات الإضافية.");
        else setBooks(data ?? []);
      }).catch(() => { if (active) setLoadError("تعذر تحميل السجلات الإضافية."); });
    return () => { active = false; };
  }, [desk, register, revision]);

  useEffect(() => {
    let active = true;
    if (canWrite && desk === "supplies") void Promise.all([
      supabase.from("inventory_schools").select("code,name").order("name"),
      supabase.rpc("list_directorate_custody_transfer_pages"),
    ]).then(([schools, custody]) => {
      if (!active) return;
      if (schools.error || custody.error) setLoadError("تعذر تحميل وجهات التسليم.");
      else setOptions({ schools: schools.data, custody: custody.data });
    }).catch(() => { if (active) setLoadError("تعذر تحميل وجهات التسليم."); });
    return () => { active = false; };
  }, [canWrite, desk, revision]);

  useEffect(() => {
    let active = true;
    setMovements(null);
    setCorrection(undefined);
    setDocumentRow(undefined);
    setPageAction(undefined);
    if (disposals || selectedId) void loadMovements(selectedId ?? "", disposals)
      .then((rows) => { if (active) setMovements(rows); })
      .catch(() => { if (active) setLoadError("تعذر تحميل حركات السجل."); });
    return () => { active = false; };
  }, [selectedId, disposals, revision]);

  useEffect(() => {
    if (!print) return;
    const finish = () => setPrint(false);
    window.addEventListener("afterprint", finish, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", finish);
    };
  }, [print]);

  function refresh() {
    setLoadError("");
    setRevision((value) => value + 1);
  }

  async function addBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const number = Number(new FormData(event.currentTarget).get("book"));
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("add_directorate_register_book", {
        p_desk: desk, p_register: register, p_book: number,
      });
      if (error) throw error;
      setBooks((current) => [...new Set([...current, number])].sort((a, b) => a - b));
      setBook(number);
      setMaterialId("");
      setNotice("السجل رقم " + number + " جاهز لإضافة الصفحات.");
    } catch {
      setNotice("تعذر تجهيز السجل. راجع الرقم والصلاحية ثم حاول مجددًا.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function addMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("add_directorate_material", {
        p_register: register, ...(book > 1 ? { p_desk: desk, p_book: book } : duty === "head" ? { p_desk: desk } : {}),
        p_page: Number(values.get("page")), p_name: String(values.get("name")), p_unit: String(values.get("unit")),
      });
      if (error) {
        setNotice(error.code === "23505" ? "رقم الصفحة مستخدم في هذا السجل." : "تعذر حفظ الصفحة. تحقق من الحقول والصلاحية.");
        return;
      }
      form.reset();
      setMaterialId(data);
      setNotice("تمت إضافة صفحة المادة.");
      refresh();
    } catch {
      setNotice("تعذر الاتصال. حدّث السجل للتحقق من الصفحة قبل إعادة الحفظ.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function postMovement(entry: MovementDraft, opening = false) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      const { p_id, p_material, p_date, p_quantity, p_serial_from, p_serial_to } = entry;
      const sendingToCustody = entry.p_party === custodyTransferParty;
      const { error } = opening ? await supabase.rpc("post_directorate_opening_balance", {
        p_id, p_material, p_date, p_quantity, p_serial_from, p_serial_to,
      }) : sendingToCustody ? await supabase.rpc("send_custody_transfer", {
        p_id, p_material, p_date, p_quantity, p_reference: entry.p_reference, p_serial_from, p_serial_to, p_signed_by: entry.p_signed_by,
      }) : await supabase.rpc("post_directorate_movement", entry);
      if (error) {
        setNotice(error.code === "55000" ? "الرصيد الافتتاحي يُسجّل قبل أول حركة في الصفحة." :
          error.code === "23514" ? "رصيد الجهة التي تُخرج المادة لا يكفي لتسجيل الحركة." :
          error.code === "22023" ? "تحقق من وجهة التسليم أو من أرقام التسلسل المتاحة." :
          "تعذر تأكيد الحركة. يمكنك إعادة المحاولة بنفس البيانات.");
        return false;
      }
      setNotice(sendingToCustody ? "تم تسجيل الإخراج وإرساله لأمين العهدة لاختيار صفحة الاستلام." :
        entry.p_direction === "dispose" ? "تم خصم الكمية وحفظ الحركة في كشف الإتلاف." : "تم تسجيل الحركة وتحديث الرصيد.");
      refresh();
      return true;
    } catch {
      setNotice("تعذر تأكيد الحركة. أعد المحاولة بنفس البيانات لتجنب التكرار.");
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const balance = movements?.reduce((total, row) => total + Math.round(row.quantity * 1000) * (row.direction === "receive" ? 1 : -1), 0);
  const registerTitle = register === "furniture" && desk === "custody" ? "سجل أثاث المديرية" : registerNames[register];
  const title = disposals ? "كشف إتلاف مواد العهدة" : registerTitle + " " + book;
  const actions = canWrite ? (entry: Movement) => entry.parent_id
    ? <Button size="sm" variant="outline" onClick={() => setDocumentRow(entry)}>
      {entry.custody_document_pending ? "تسجيل" : "تعديل"} {documentLabels[entry.direction]}
    </Button>
    : <div className="flex justify-center gap-1 whitespace-nowrap">
        <Button size="sm" variant="outline" onClick={() => setCorrection({ id: entry.id, remove: false })}>تعديل</Button>
        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCorrection({ id: entry.id, remove: true })}>حذف</Button>
      </div> : undefined;
  const correctedRow = movements?.find((row) => row.id === correction?.id);
  const makeTable = (rowActions?: typeof actions) => disposals ? <table className="stock-register-table w-full text-sm">
    <thead><tr>{["التاريخ", "المادة", "رقم الصفحة", "الوحدة", "الكمية المتلفة", "رقم المحضر", "جهة الإتلاف"].map((label) => <th key={label}>{label}</th>)}{rowActions && <th>الإجراءات</th>}</tr></thead>
    <tbody>{movements?.map((row) => {
      const item = materials.find((entry) => entry.id === row.material_id);
      return <tr key={row.id}><td>{row.posted_on}</td><td>{item?.name ?? "—"}</td><td>{item?.page_no ?? "—"}</td>
        <td>{item?.unit ?? "—"}</td><td>{row.quantity}</td><td>{row.reference}</td><td>{row.party}</td>{rowActions && <td>{rowActions(row)}</td>}</tr>;
    })}</tbody>
  </table> : material && <RegisterTable material={material} movements={movements ?? []} actions={rowActions} />;

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
      <Button variant={disposals ? "outline" : "default"} aria-pressed={!disposals} disabled={busy}
        onClick={() => { setDisposals(false); setNotice(""); }}><Archive size={16} className="me-2" /> السجلات</Button>
      {desk === "custody" && <Button variant={disposals ? "default" : "outline"} aria-pressed={disposals} disabled={busy}
        onClick={() => { setDisposals(true); setNotice(""); }}><Trash2 size={16} className="me-2" /> كشف الإتلاف</Button>}
      <Button className="ms-auto" variant="outline" disabled={busy} onClick={refresh}>تحديث</Button>
    </div>
    {!disposals && desk === "custody" && canWrite && <CustodyTransferInbox revision={revision} onReceived={(register, book, id) => {
      setRegister(register);
      setBook(book);
      setMaterialId(id);
      setNotice("تم تسجيل الإدخال في صفحة العهدة المحددة.");
      refresh();
    }} />}
    {!disposals && <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
      <Field label="السجل"><select className={selectStyle} value={register} disabled={busy} onChange={(e) => {
        setRegister(e.target.value as Register);
        setBook(1);
        setBooks([]);
        setMaterialId("");
        setNotice("");
      }}>{registers.map((key) => <option key={key} value={key}>{key === "furniture" && desk === "custody" ? "سجل أثاث المديرية" : registerNames[key]}</option>)}</select></Field>
      <Field label="رقم السجل"><select className={selectStyle} value={book} disabled={busy} onChange={(event) => {
        setBook(Number(event.target.value));
        setMaterialId("");
        setNotice("");
      }}>
        {[1, ...books].map((number) => <option key={number} value={number}>{registerTitle} {number}</option>)}
      </select></Field>
      <Field label="صفحة المادة"><select className={selectStyle} value={material?.id ?? ""} disabled={busy} onChange={(e) => {
        setMaterialId(e.target.value);
        setNotice("");
      }}>
        <option value="" disabled>اختر صفحة مادة</option>
        {pages.map((entry) =>
          <option key={entry.id} value={entry.id}>{entry.page_no} — {entry.name}</option>)}
      </select></Field>
      {canWrite && <details className="sm:col-span-2">
        <summary className="cursor-pointer font-semibold text-[#173e31]">إضافة سجل</summary>
        <form key={register} onSubmit={addBook} className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="رقم السجل الجديد"><Input name="book" type="number" min={2} max={2147483647} defaultValue={Math.max(1, ...books) + 1} required disabled={busy} /></Field>
          <Button disabled={busy}>حفظ السجل</Button>
        </form>
      </details>}
      {canWrite && <details className="sm:col-span-2">
        <summary className="cursor-pointer font-semibold text-[#173e31]">إضافة صفحة مادة</summary>
        <form onSubmit={addMaterial} className="mt-3 grid items-end gap-3 sm:grid-cols-4">
          <Field label="رقم الصفحة"><Input name="page" type="number" min={1} max={2147483647} required disabled={busy} /></Field>
          <Field label="اسم المادة"><Input name="name" maxLength={250} required disabled={busy} /></Field>
          <Field label="الوحدة"><Input name="unit" maxLength={60} required disabled={busy} /></Field>
          <Button disabled={busy}>حفظ الصفحة</Button>
        </form>
      </details>}
    </div>}
    {loadError && <p className="text-red-800" role="alert">{loadError}</p>}
    {notice && <p className="rounded-lg border bg-white p-3" role="status">{notice}</p>}
    {(material || disposals) && <article className="space-y-4 rounded-xl border bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-xl font-bold"><ClipboardList size={20} />{title}</h2>
          {material && <p className="text-sm text-muted-foreground">صفحة {material.page_no} · {material.name} · الوحدة {material.unit}</p>}
        </div>
        <Button variant="outline" disabled={!movements || !!loadError} onClick={() => setPrint(true)}><Printer size={16} className="me-2"/> طباعة</Button>
      </div>
      {material && material.id === initialDocument?.material_id && initialDocument.reference && <p className="text-sm">نتيجة البحث عن المستند <bdi>{initialDocument.reference}</bdi></p>}
      {material && movements && <p className="font-semibold">الرصيد الحالي {(balance ?? 0) / 1000} {material.unit}</p>}
      {material && canWrite && !disposals && <>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPageAction("edit")}>تعديل صفحة المادة</Button>
          <Button variant="outline" disabled={!movements || movements.length > 0}
            onClick={() => setPageAction("delete")}>حذف الصفحة</Button>
          {movements && movements.length > 0 && <span className="self-center text-xs text-muted-foreground">حذف الصفحة متاح للصفحات الخالية.</span>}
        </div>
        {pageAction && <MaterialPageForm key={material.id + pageAction} material={material} remove={pageAction === "delete"} requireReason={isEducationDirector}
          onCancel={() => setPageAction(undefined)} onSaved={() => { setNotice(pageAction === "delete" ? "تم حذف الصفحة." : "تم تعديل بيانات الصفحة."); refresh(); }} />}
        {movements?.length === 0 && <MovementForm key={material.id + "/opening"} {...{ material, options, busy, postMovement }} opening />}
        <MovementForm key={material.id} {...{ material, options, busy, postMovement }} />
        {desk === "custody" && register !== "licenses" && movements && <MovementForm key={material.id + "/disposal"}
          {...{ material, options, busy, postMovement }} disposalOnly balance={(balance ?? 0) / 1000} />}
      </>}
      {documentRow && <CustodyTransferDocument key={documentRow.id} row={documentRow} onCancel={() => setDocumentRow(undefined)}
        onSaved={() => { setNotice("تم حفظ رقم مستند العهدة."); refresh(); }} />}
      {correctedRow && correction && <MovementCorrection key={correction.id + String(correction.remove)} row={correctedRow} requireReason={isEducationDirector}
        material={materials.find((item) => item.id === correctedRow.material_id)} remove={correction.remove}
        onCancel={() => setCorrection(undefined)} onSaved={() => { setNotice(correction.remove ? "تم حذف الحركة وتحديث الرصيد." : "تم تعديل الحركة وتحديث الرصيد."); refresh(); }} />}
      {!movements ? <p role="status">{loadError ? "البيانات غير متاحة." : "جارٍ تحميل الحركات…"}</p> :
        <><div className="overflow-x-auto">{makeTable(actions)}</div>{!movements.length && <p className="text-sm text-muted-foreground">لا توجد حركات مسجّلة.</p>}</>}
    </article>}
    {!material && !disposals && !loadError && <p>اختر صفحة من السجل، أو أضف صفحة جديدة إذا كانت لديك صلاحية التسجيل.</p>}
    {print && createPortal(<article id="directorate-print" className={material?.register === "licenses" && !disposals ? "stock-landscape" : ""} dir="rtl">
      <header><img src={ministryLogo} alt="شعار الوزارة" /><div><p>{ministryName}</p><h1>{directorateName}</h1><p>قسم اللوازم · {staffDuties[desk].title}</p></div></header>
      <h2>{title}</h2>
      {material && !disposals && <p>رقم الصفحة {material.page_no} · المادة {material.name} · الوحدة {material.unit}</p>}
      {makeTable()}
      {!movements?.length && <p>لا توجد حركات مسجّلة.</p>}
    </article>, document.body)}
  </section>;
}

function CustodyTransferDocument({ row, onCancel, onSaved }: {
  row: Movement; onCancel: () => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const reference = String(new FormData(event.currentTarget).get("reference") ?? "").trim();
    if (!reference) { setError("أدخل رقم المستند."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("set_custody_transfer_document", {
        p_id: row.id, p_expected: row.revision_at ?? row.recorded_at, p_reference: reference,
      });
      if (result.error) {
        setError(result.error.code === "40001" ? "تغيرت الحركة. حدّث السجل ثم أعد المحاولة." : "تعذر تسجيل رقم المستند.");
      } else onSaved();
    } catch {
      setError("تعذر الاتصال بخدمة المستندات.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="space-y-3 rounded-lg border bg-[#f6f9f6] p-3" onSubmit={save}>
    <h3 className="font-semibold">مستند حركة العهدة · {row.posted_on} · الكمية {row.quantity}</h3>
    <Field label={documentLabels[row.direction]}>
      <Input name="reference" maxLength={150} required autoFocus disabled={busy}
        defaultValue={row.custody_document_pending ? "" : row.reference} />
    </Field>
    <div className="flex gap-2"><Button disabled={busy}>حفظ رقم المستند</Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>إلغاء</Button></div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function MaterialPageForm({ material, remove, requireReason, onCancel, onSaved }: {
  material: Material; remove: boolean; requireReason: boolean; onCancel: () => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { error: failure } = await supabase.rpc("change_directorate_material_page", {
        p_id: material.id, p_expected_page: material.page_no, p_expected_name: material.name,
        p_expected_unit: material.unit, p_delete: remove,
        ...(requireReason ? { p_reason: String(fields.get("reason")).trim() } : {}),
        ...(!remove ? { p_page: Number(fields.get("page")), p_name: String(fields.get("name")), p_unit: String(fields.get("unit")) } : {}),
      });
      if (failure) {
        setError(failure.code === "23505" ? "رقم الصفحة مستخدم في السجل." :
          failure.code === "23514" ? remove ? "الصفحة تحتوي على حركات." : "اسم المادة ووحدتها مرتبطان بتحويل مسجّل." :
          failure.code === "40001" ? "الصفحة تغيّرت. حدّث السجل وأعد المحاولة." : "تعذر حفظ الصفحة. تحقق من الحقول والصلاحيات.");
      } else onSaved();
    } catch {
      setError("تعذر الاتصال. حدّث السجل للتأكد من حفظ التغيير.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="space-y-3 rounded-lg border bg-[#f6f9f6] p-3" onSubmit={save}>
    {remove ? <p>هل أنت متأكد من حذف صفحة {material.page_no} الخاصة بمادة «{material.name}»؟</p> :
      <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
        <Field label="رقم الصفحة"><Input name="page" type="number" min={1} max={2147483647} defaultValue={material.page_no} required /></Field>
        <Field label="اسم المادة"><Input name="name" maxLength={250} defaultValue={material.name} required /></Field>
        <Field label="الوحدة"><Input name="unit" maxLength={60} defaultValue={material.unit} required /></Field>
      </fieldset>}
    {requireReason && <Field label="سبب التغيير"><Input name="reason" maxLength={500} required /></Field>}
    <div className="flex gap-2"><Button disabled={busy} variant={remove ? "destructive" : "default"}>{remove ? "تأكيد حذف الصفحة" : "حفظ بيانات الصفحة"}</Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>إلغاء</Button></div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function MovementCorrection({ row, material, remove, requireReason, onCancel, onSaved }: {
  row: Movement; material: Material | undefined; remove: boolean; requireReason: boolean; onCancel: () => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!row || busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("correct_directorate_movement", {
        p_id: row.id, p_expected: row.revision_at ?? row.recorded_at, p_delete: remove,
        ...(requireReason ? { p_reason: String(values.get("reason")).trim() } : {}),
        ...(!remove ? {
          p_date: String(values.get("date")), p_reference: String(values.get("reference")),
          p_party: String(values.get("party") ?? row.party),
          ...(material?.register === "licenses" ? { p_serial_from: Number(values.get("from")),
            p_serial_to: Number(values.get("to")), p_signed_by: String(values.get("signature")) } :
            { p_quantity: Number(values.get("quantity")) }),
        } : {}),
      });
      if (result.error) {
        setError(result.error.code === "23514" ? "العملية تؤثر على رصيد حركة لاحقة أو على تسلسل مستخدم." :
          result.error.code === "40001" ? "تغيّر القيد. حدّث السجل قبل إعادة المحاولة." : "تعذر حفظ التغيير. راجع البيانات وصلاحية الحساب.");
        return;
      }
      onSaved();
    } catch {
      setError("تعذر التأكد من العملية. حدّث السجل قبل إعادة المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label={remove ? "حذف حركة" : "تعديل حركة"} className="space-y-3 rounded-lg border bg-[#f6f9f6] p-3">
    <h3 className="font-semibold">{remove ? "حذف حركة" : "تعديل حركة"} · {row.posted_on} · {row.reference}</h3>
    <form className="space-y-3" onSubmit={save}>
      {!remove && <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
        <Field label="التاريخ"><Input name="date" type="date" defaultValue={row.posted_on} required /></Field>
        <Field label={material?.register === "licenses" ? "بناءً على" : documentLabels[row.direction]}><Input name="reference" defaultValue={row.reference} maxLength={150} required /></Field>
        <Field label="الجهة"><Input name="party" defaultValue={row.party} maxLength={250}
          readOnly={!!row.school_code || row.party === "عهدة المديرية" || row.party === custodyTransferParty} required /></Field>
        {material?.register === "licenses" ? <>
          <Field label="التسلسل من"><Input name="from" type="number" min={0} defaultValue={row.serial_from ?? ""} required /></Field>
          <Field label="التسلسل إلى"><Input name="to" type="number" min={0} defaultValue={row.serial_to ?? ""} required /></Field>
          <Field label="اسم الموقّع"><Input name="signature" defaultValue={row.signed_by ?? ""} maxLength={150} /></Field>
        </> : <Field label="الكمية"><Input name="quantity" type="number" step="0.001" min={0.001} max={1000000000} defaultValue={row.quantity} required /></Field>}
      </fieldset>}
      {requireReason && <Field label="سبب التغيير"><Input name="reason" maxLength={500} required /></Field>}
      {remove && <p>هل أنت متأكد من حذف الحركة؟ سيُعاد احتساب الرصيد، وإذا كانت الحركة تحويلًا فسيُحذف القيد المقابل أيضًا.</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} variant={remove ? "destructive" : "default"}>{remove ? "تأكيد حذف الحركة" : "حفظ التعديل"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>إلغاء</Button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}

function MovementForm({ material, options, busy, postMovement, disposalOnly = false, opening = false, balance }: {
  material: Material; options: Options; busy: boolean; postMovement: (entry: MovementDraft, opening?: boolean) => Promise<boolean>;
  disposalOnly?: boolean; opening?: boolean; balance?: number;
}) {
  const [direction, setDirection] = useState<Movement["direction"]>(disposalOnly ? "dispose" : "receive");
  const [route, setRoute] = useState("other");
  const [pending, setPending] = useState<MovementDraft>();
  const lastAttempt = useRef<MovementDraft>();
  const licenses = material.register === "licenses";
  const supplies = material.desk === "supplies";
  const toCustody = supplies && (direction === "issue" || material.register === "furniture") && route === "custody";
  const sendToCustody = toCustody && direction === "issue";
  const selectCustodyPage = toCustody && !sendToCustody;
  const toSchool = supplies && route === "school";
  const targets = options.custody.filter((entry) => entry.name === material.name && entry.unit === material.unit);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    if (pending) {
      if (await postMovement(pending, opening)) { setPending(undefined); lastAttempt.current = undefined; form.reset(); }
      return;
    }
    const values = new FormData(form);
    const entry: MovementDraft = {
      p_id: crypto.randomUUID(), p_material: material.id, p_direction: direction,
      p_date: String(values.get("date")), p_reference: String(values.get("reference")),
      p_party: sendToCustody ? custodyTransferParty : String(values.get("party") ?? ""), p_quantity: licenses ? 1 : Number(values.get("quantity")),
      ...(licenses ? { p_serial_from: Number(values.get("from")), p_serial_to: Number(values.get("to")), p_signed_by: String(values.get("signature")) } : {}),
      ...(selectCustodyPage ? { p_custody_material: String(values.get("target")) } : toSchool ? { p_school: String(values.get("target")) } : {}),
    };
    const { p_id: omitted, ...fields } = entry;
    if (lastAttempt.current) {
      const { p_id: previousId, ...previous } = lastAttempt.current;
      if (JSON.stringify(previous) === JSON.stringify(fields)) entry.p_id = previousId;
    }
    lastAttempt.current = entry;
    setPending(entry);
    if (await postMovement(entry, opening)) { setPending(undefined); lastAttempt.current = undefined; form.reset(); }
  }

  return <details className="rounded-lg border bg-[#f6f9f6] p-3">
    <summary className="cursor-pointer font-semibold">{opening ? "تسجيل رصيد افتتاحي" : disposalOnly ? "إتلاف كمية من هذه المادة" : "تسجيل استلام أو إخراج"}</summary>
    <form onSubmit={submit} className="mt-3 space-y-3">
      <fieldset disabled={busy || !!pending} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!disposalOnly && !opening && <Field label="الحركة"><select className={selectStyle} value={direction} onChange={(e) => {
          setDirection(e.target.value as Movement["direction"]);
          if (e.target.value === "receive" && material.register !== "furniture" && route === "custody") setRoute("other");
        }}>
          <option value="receive">إدخال (استلام)</option><option value="issue">{movementNames.issue}</option>
        </select></Field>}
        <Field label="التاريخ"><Input name="date" type="date" defaultValue={ammanDate()} required /></Field>
        {!opening && <Field label={licenses ? "بناءً على" : documentLabels[direction]}><Input name="reference" maxLength={150} required /></Field>}
        {supplies && !opening && <Field label={direction === "receive" ? "نوع الجهة المسلّمة" : "نوع الجهة المستلمة"}>
          <select className={selectStyle} value={route} onChange={(e) => setRoute(e.target.value)}>
            <option value="other">الوزارة أو جهة حكومية أو قسم في المديرية</option>
            <option value="school">مدرسة</option>
            {(direction === "issue" || material.register === "furniture") && <option value="custody">عهدة المديرية</option>}
          </select>
        </Field>}
        {!opening && !sendToCustody && <Field label={toCustody ? "الصفحة المطابقة في سجل العهدة" : direction === "receive" ? "الجهة المسلّمة" : direction === "dispose" ? "جهة الإتلاف" : "الجهة المستلمة"}>
          {(toCustody || toSchool) ? <select key={route} className={selectStyle} name="target" defaultValue="" required>
            <option value="" disabled>{toCustody ? "اختر صفحة مطابقة" : "اختر المدرسة"}</option>
            {toCustody ? targets.map((target) => <option key={target.id} value={target.id}>سجل {target.book_no} · صفحة {target.page_no} — {target.name}</option>) :
              options.schools.map((school) => <option key={school.code} value={school.code}>{school.name}</option>)}
          </select> : <Input name="party" maxLength={250} required />}
        </Field>}
        {sendToCustody && <p className="text-sm text-muted-foreground">أمين العهدة يحدد السجل والصفحة ورقم مستند الإدخال عند الاستلام.</p>}
        {selectCustodyPage && !targets.length && <p className="text-sm">يضيف أمين العهدة أولًا صفحة أثاث بالاسم والوحدة نفسيهما.</p>}
        {licenses ? <>
          <Field label="رقم التسلسل من"><Input name="from" type="number" min={0} max={999999999999} required /></Field>
          <Field label="رقم التسلسل إلى"><Input name="to" type="number" min={0} max={999999999999} required /></Field>
          {!opening && <Field label="اسم الموقّع لإدراجه في السجل"><Input name="signature" maxLength={150} /></Field>}
        </> : <Field label="الكمية"><Input name="quantity" type="number" step="0.001" min={0.001} max={disposalOnly ? balance : 1000000000} required /></Field>}
      </fieldset>
      {direction === "dispose" && <p className="text-sm">المتاح للإتلاف {balance} {material.unit}. بعد الحفظ تظهر الحركة في كشف الإتلاف.</p>}
      <div className="flex gap-2"><Button disabled={busy || (disposalOnly && !balance)}>{pending ? "إعادة محاولة التسجيل" : opening ? "حفظ الرصيد الافتتاحي" : disposalOnly ? "حفظ الإتلاف" : "تسجيل الحركة"}</Button>
        {pending && <Button variant="outline" type="button" disabled={busy} onClick={() => setPending(undefined)}>مراجعة البيانات</Button>}</div>
    </form>
  </details>;
}
