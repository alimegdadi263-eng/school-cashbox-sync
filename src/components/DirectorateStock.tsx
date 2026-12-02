import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, ClipboardList, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { directorateName, ministryLogo, ministryName } from "@/lib/directorateBrand";
import { ammanDate, registerNames, staffDuties, type Duty, type Material, type Movement, type Register } from "@/lib/directorateSupplies";
import type { InventorySchool } from "@/lib/inventoryExchange";

const selectStyle = "h-10 w-full rounded-md border border-input bg-white px-2";
const registers = Object.keys(registerNames) as Register[];
const movementNames = { receive: "استلام", issue: "إخراج", dispose: "إتلاف" };
type TransferTarget = { id: string; name: string; unit: string; page_no: number };
type Options = { schools: InventorySchool[]; custody: TransferTarget[] };
type MovementDraft = Database["public"]["Functions"]["post_directorate_movement"]["Args"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm"><span>{label}</span>{children}</label>;
}

function RegisterTable({ material, movements }: { material: Material; movements: Movement[] }) {
  if (material.register === "licenses") {
    return <table className="stock-register-table w-full text-sm">
      <thead>
        <tr><th colSpan={7} scope="colgroup">الاستلام</th><th colSpan={7} scope="colgroup">الإخراج</th></tr>
        <tr>{["الجهة المسلّمة", "الجهة المستلمة"].map((party) =>
          ["التاريخ", party, "بناءً على", "التسلسل من", "التسلسل إلى", "العدد", "التوقيع"]
            .map((label) => <th key={party + label} scope="col">{label}</th>))}</tr>
      </thead>
      <tbody>{movements.map((entry) => {
        const values = [entry.posted_on, entry.party, entry.reference, entry.serial_from, entry.serial_to, entry.quantity, entry.signed_by];
        const cells = entry.direction === "receive" ? [...values, ...Array(7).fill(null)] : [...Array(7).fill(null), ...values];
        return <tr key={entry.id}>{cells.map((value, index) => <td key={index}>{value ?? ""}</td>)}</tr>;
      })}</tbody>
    </table>;
  }

  let balance = 0;
  return <table className="stock-register-table w-full text-sm">
    <thead>
      <tr><th rowSpan={2}>التاريخ</th><th rowSpan={2}>رقم مستند الإدخال أو الإخراج</th>
        <th rowSpan={2}>الجهة المسلّمة أو المستلمة</th><th colSpan={3} scope="colgroup">الكميات</th></tr>
      <tr><th scope="col">المستلمة</th><th scope="col">المصروفة</th><th scope="col">الرصيد</th></tr>
    </thead>
    <tbody>{movements.map((entry) => {
      const received = entry.direction === "receive";
      balance += Math.round(entry.quantity * 1000) * (received ? 1 : -1);
      return <tr key={entry.id}><td>{entry.posted_on}</td><td>{entry.reference}</td>
        <td>{entry.party}{entry.direction === "dispose" ? " (إتلاف)" : ""}</td><td>{received ? entry.quantity : ""}</td>
        <td>{received ? "" : entry.quantity}</td><td>{balance / 1000}</td></tr>;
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

export default function DirectorateStock({ duty, desk }: { duty: Duty; desk: Material["desk"] }) {
  const [register, setRegister] = useState<Register>("furniture");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialId, setMaterialId] = useState("");
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [options, setOptions] = useState<Options>({ schools: [], custody: [] });
  const [disposals, setDisposals] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [print, setPrint] = useState(false);
  const canWrite = duty === desk || duty === "head";
  const material = materials.find((entry) => entry.id === materialId && entry.desk === desk && entry.register === register);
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
        setMaterialId((id) => rows.some((entry) => entry.id === id) ? id : rows[0]?.id ?? "");
      } catch {
        if (active) setLoadError("تعذر تحميل صفحات السجل.");
      }
    })();
    return () => { active = false; };
  }, [desk, register, disposals, revision]);

  useEffect(() => {
    let active = true;
    if (canWrite && desk === "supplies") void Promise.all([
      supabase.from("inventory_schools").select("code,name").order("name"),
      supabase.rpc("find_custody_materials"),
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
        p_register: register, ...(duty === "head" ? { p_desk: desk } : {}), p_page: Number(values.get("page")), p_name: String(values.get("name")), p_unit: String(values.get("unit")),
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

  async function postMovement(entry: MovementDraft) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("post_directorate_movement", entry);
      if (error) {
        setNotice(error.code === "23514" ? "رصيد الجهة التي تُخرج المادة لا يكفي لتسجيل الحركة." :
          error.code === "22023" ? "تحقق من وجهة التسليم أو من أرقام التسلسل المتاحة." :
          "تعذر تأكيد الحركة. يمكنك إعادة المحاولة بنفس البيانات.");
        return false;
      }
      setNotice("تم تسجيل الحركة وتحديث الرصيد.");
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
  const title = disposals ? "كشف إتلاف مواد العهدة" : register === "furniture" && desk === "custody" ? "سجل أثاث المديرية" : registerNames[register];
  const table = disposals ? <table className="stock-register-table w-full text-sm">
    <thead><tr>{["التاريخ", "المادة", "رقم الصفحة", "الوحدة", "الكمية المتلفة", "رقم المحضر", "جهة الإتلاف"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
    <tbody>{movements?.map((row) => {
      const item = materials.find((entry) => entry.id === row.material_id);
      return <tr key={row.id}><td>{row.posted_on}</td><td>{item?.name ?? "—"}</td><td>{item?.page_no ?? "—"}</td>
        <td>{item?.unit ?? "—"}</td><td>{row.quantity}</td><td>{row.reference}</td><td>{row.party}</td></tr>;
    })}</tbody>
  </table> : material && <RegisterTable material={material} movements={movements ?? []} />;

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
      <Button variant={disposals ? "outline" : "default"} aria-pressed={!disposals} disabled={busy}
        onClick={() => { setDisposals(false); setNotice(""); }}><Archive size={16} className="me-2" /> السجلات</Button>
      {desk === "custody" && <Button variant={disposals ? "default" : "outline"} aria-pressed={disposals} disabled={busy}
        onClick={() => { setDisposals(true); setNotice(""); }}><Trash2 size={16} className="me-2" /> سلة الإتلاف</Button>}
      <Button className="ms-auto" variant="outline" disabled={busy} onClick={refresh}>تحديث</Button>
    </div>
    {!disposals && <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
      <Field label="السجل"><select className={selectStyle} value={register} disabled={busy} onChange={(e) => {
        setRegister(e.target.value as Register);
        setNotice("");
      }}>{registers.map((key) => <option key={key} value={key}>{key === "furniture" && desk === "custody" ? "سجل أثاث المديرية" : registerNames[key]}</option>)}</select></Field>
      <Field label="صفحة المادة"><select className={selectStyle} value={material?.id ?? ""} disabled={busy} onChange={(e) => {
        setMaterialId(e.target.value);
        setNotice("");
      }}>
        <option value="" disabled>اختر صفحة مادة</option>
        {materials.filter((entry) => entry.desk === desk && entry.register === register).map((entry) =>
          <option key={entry.id} value={entry.id}>{entry.page_no} — {entry.name}</option>)}
      </select></Field>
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
      {material && movements && <p className="font-semibold">الرصيد الحالي {(balance ?? 0) / 1000} {material.unit}</p>}
      {material && canWrite && !disposals && <MovementForm key={material.id} {...{ material, options, busy, postMovement }} />}
      {canWrite && movements && <MovementCorrection key={selectedId ?? "disposals"} rows={movements} materials={materials} onSaved={refresh} />}
      {!movements ? <p role="status">{loadError ? "البيانات غير متاحة." : "جارٍ تحميل الحركات…"}</p> :
        <><div className="overflow-x-auto">{table}</div>{!movements.length && <p className="text-sm text-muted-foreground">لا توجد حركات مسجّلة.</p>}</>}
    </article>}
    {!material && !disposals && !loadError && <p>اختر صفحة من السجل، أو أضف صفحة جديدة إذا كانت لديك صلاحية التسجيل.</p>}
    {print && createPortal(<article id="directorate-print" className={material?.register === "licenses" && !disposals ? "stock-landscape" : ""} dir="rtl">
      <header><img src={ministryLogo} alt="شعار الوزارة" /><div><p>{ministryName}</p><h1>{directorateName}</h1><p>قسم اللوازم · {staffDuties[desk].title}</p></div></header>
      <h2>{title}</h2>
      {material && !disposals && <p>رقم الصفحة {material.page_no} · المادة {material.name} · الوحدة {material.unit}</p>}
      {table}
      {!movements?.length && <p>لا توجد حركات مسجّلة.</p>}
    </article>, document.body)}
  </section>;
}

function MovementCorrection({ rows, materials, onSaved }: { rows: Movement[]; materials: Material[]; onSaved: () => void }) {
  const [id, setId] = useState("");
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const row = rows.find((entry) => entry.id === id && !entry.parent_id);
  const material = materials.find((entry) => entry.id === row?.material_id);
  if (!rows.some((entry) => !entry.parent_id)) return null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!row || busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("correct_directorate_movement", {
        p_id: row.id, p_expected: row.revision_at ?? row.recorded_at, p_delete: remove,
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
      setId("");
      setRemove(false);
      onSaved();
    } catch {
      setError("تعذر التأكد من العملية. حدّث السجل قبل إعادة المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="space-y-3 rounded-lg border p-3">
    <summary className="cursor-pointer font-semibold">تعديل أو حذف حركة</summary>
    <Field label="اختر الحركة"><select className={selectStyle} value={id} disabled={busy} onChange={(event) => {
      setId(event.target.value); setRemove(false); setError("");
    }}>
      <option value="">اختر حركة من السجل</option>
      {rows.filter((entry) => !entry.parent_id).map((entry) => <option key={entry.id} value={entry.id}>
        {entry.posted_on} · {movementNames[entry.direction]} · {entry.reference} · {entry.quantity} · {entry.party}
      </option>)}
    </select></Field>
    {row && <form key={row.id} className="space-y-3" onSubmit={save}>
      {!remove && <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
        <Field label="التاريخ"><Input name="date" type="date" defaultValue={row.posted_on} required /></Field>
        <Field label="رقم المستند"><Input name="reference" defaultValue={row.reference} maxLength={150} required /></Field>
        <Field label="الجهة"><Input name="party" defaultValue={row.party} maxLength={250} readOnly={!!row.school_code || row.party === "عهدة المديرية"} required /></Field>
        {material?.register === "licenses" ? <>
          <Field label="التسلسل من"><Input name="from" type="number" min={0} defaultValue={row.serial_from ?? ""} required /></Field>
          <Field label="التسلسل إلى"><Input name="to" type="number" min={0} defaultValue={row.serial_to ?? ""} required /></Field>
          <Field label="اسم الموقّع"><Input name="signature" defaultValue={row.signed_by ?? ""} maxLength={150} /></Field>
        </> : <Field label="الكمية"><Input name="quantity" type="number" step="0.001" min={0.001} max={1000000000} defaultValue={row.quantity} required /></Field>}
      </fieldset>}
      {remove && <p>سيُحذف القيد من السجل ويُعاد احتساب الرصيد. إذا كان القيد تحويلًا، يُحذف القيد المقابل أيضًا.</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} variant={remove ? "destructive" : "default"}>{remove ? "تأكيد حذف الحركة" : "حفظ التعديل"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setRemove(!remove)}>{remove ? "رجوع" : "حذف الحركة"}</Button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </details>;
}

function MovementForm({ material, options, busy, postMovement }: {
  material: Material; options: Options; busy: boolean; postMovement: (entry: MovementDraft) => Promise<boolean>;
}) {
  const [direction, setDirection] = useState<Movement["direction"]>("receive");
  const [route, setRoute] = useState("other");
  const [pending, setPending] = useState<MovementDraft>();
  const lastAttempt = useRef<MovementDraft>();
  const licenses = material.register === "licenses";
  const supplies = material.desk === "supplies";
  const toCustody = supplies && material.register === "furniture" && route === "custody";
  const toSchool = supplies && route === "school";
  const targets = options.custody.filter((entry) => entry.name === material.name && entry.unit === material.unit);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    if (pending) {
      if (await postMovement(pending)) { setPending(undefined); lastAttempt.current = undefined; form.reset(); }
      return;
    }
    const values = new FormData(form);
    const entry: MovementDraft = {
      p_id: crypto.randomUUID(), p_material: material.id, p_direction: direction,
      p_date: String(values.get("date")), p_reference: String(values.get("reference")),
      p_party: String(values.get("party") ?? ""), p_quantity: licenses ? 1 : Number(values.get("quantity")),
      ...(licenses ? { p_serial_from: Number(values.get("from")), p_serial_to: Number(values.get("to")), p_signed_by: String(values.get("signature")) } : {}),
      ...(toCustody ? { p_custody_material: String(values.get("target")) } : toSchool ? { p_school: String(values.get("target")) } : {}),
    };
    const { p_id: omitted, ...fields } = entry;
    if (lastAttempt.current) {
      const { p_id: previousId, ...previous } = lastAttempt.current;
      if (JSON.stringify(previous) === JSON.stringify(fields)) entry.p_id = previousId;
    }
    lastAttempt.current = entry;
    setPending(entry);
    if (await postMovement(entry)) { setPending(undefined); lastAttempt.current = undefined; form.reset(); }
  }

  return <details className="rounded-lg border bg-[#f6f9f6] p-3">
    <summary className="cursor-pointer font-semibold">تسجيل حركة</summary>
    <form onSubmit={submit} className="mt-3 space-y-3">
      <fieldset disabled={busy || !!pending} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="الحركة"><select className={selectStyle} value={direction} onChange={(e) => setDirection(e.target.value as Movement["direction"])}>
          <option value="receive">{movementNames.receive}</option><option value="issue">{movementNames.issue}</option>
          {material.desk === "custody" && !licenses && <option value="dispose">{movementNames.dispose}</option>}
        </select></Field>
        <Field label="التاريخ"><Input name="date" type="date" defaultValue={ammanDate()} required /></Field>
        <Field label={licenses ? "بناءً على" : direction === "dispose" ? "رقم محضر الإتلاف" : "رقم مستند الإدخال أو الإخراج"}><Input name="reference" maxLength={150} required /></Field>
        {supplies && <Field label={direction === "receive" ? "نوع الجهة المسلّمة" : "نوع الجهة المستلمة"}>
          <select className={selectStyle} value={route} onChange={(e) => setRoute(e.target.value)}>
            <option value="other">الوزارة أو جهة حكومية أو قسم في المديرية</option>
            <option value="school">مدرسة</option>
            {material.register === "furniture" && <option value="custody">عهدة المديرية</option>}
          </select>
        </Field>}
        <Field label={toCustody ? "الصفحة المطابقة في سجل العهدة" : direction === "receive" ? "الجهة المسلّمة" : direction === "dispose" ? "جهة الإتلاف" : "الجهة المستلمة"}>
          {(toCustody || toSchool) ? <select key={route} className={selectStyle} name="target" defaultValue="" required>
            <option value="" disabled>{toCustody ? "اختر صفحة مطابقة" : "اختر المدرسة"}</option>
            {toCustody ? targets.map((target) => <option key={target.id} value={target.id}>{target.page_no} — {target.name}</option>) :
              options.schools.map((school) => <option key={school.code} value={school.code}>{school.name}</option>)}
          </select> : <Input name="party" maxLength={250} required />}
        </Field>
        {toCustody && !targets.length && <p className="text-sm">يضيف أمين العهدة أولًا صفحة أثاث بالاسم والوحدة نفسيهما.</p>}
        {licenses ? <>
          <Field label="رقم التسلسل من"><Input name="from" type="number" min={0} max={999999999999} required /></Field>
          <Field label="رقم التسلسل إلى"><Input name="to" type="number" min={0} max={999999999999} required /></Field>
          <Field label="اسم الموقّع لإدراجه في السجل"><Input name="signature" maxLength={150} /></Field>
        </> : <Field label="الكمية"><Input name="quantity" type="number" step="0.001" min={0.001} max={1000000000} required /></Field>}
      </fieldset>
      {direction === "dispose" && <p className="text-sm">سيُخصم العدد من الرصيد ويظهر القيد في كشف الإتلاف.</p>}
      <div className="flex gap-2"><Button disabled={busy}>{pending ? "إعادة محاولة التسجيل" : "تسجيل الحركة"}</Button>
        {pending && <Button variant="outline" type="button" disabled={busy} onClick={() => setPending(undefined)}>مراجعة البيانات</Button>}</div>
    </form>
  </details>;
}
