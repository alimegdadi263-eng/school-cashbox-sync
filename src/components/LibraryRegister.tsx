import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Printer } from "lucide-react";
import { enqueueRegisterDeletion, enqueueRegisterPages, flushRegisterPages } from "@/lib/schoolRegisterPages";
import RemoveSchoolReportButton from "@/components/RemoveSchoolReportButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lanLoad, lanSave, useLanSync } from "@/hooks/useLanStorage";
import { supabase } from "@/integrations/supabase/client";
import { ministryName } from "@/lib/directorateBrand";
import { libraryStorageKey, publicLibraryEntry, type LibraryEntry, type SharedLibraryEntry } from "@/lib/libraryRegister";
import StatisticsChart from "@/components/StatisticsChart";

const detailsFields = {
  author: "المؤلف", title: "الكتاب", part: "الجزء", edition: "الطبعة",
  publisher: "الناشر وعنوانه", publication: "تاريخ النشر",
} as const;
const movementFields = {
  sender: "المرسل", incomingNumber: "رقم المستند الذي ورد منه", incomingDate: "تاريخ المستند الذي ورد منه",
  outgoingMethod: "كيفية إخراجه", outgoingNumber: "رقم مستند الإخراج", outgoingDate: "تاريخ مستند الإخراج",
  notes: "ملاحظات", classification: "رقم التصنيف",
} as const;

type PrintableEntry = SharedLibraryEntry & Partial<Pick<LibraryEntry, "fils" | "dinars">>;

function LibraryTable({ entries, movement = false, prices = false }: {
  entries: PrintableEntry[]; movement?: boolean; prices?: boolean;
}) {
  return <table className="stock-register-table w-full text-sm">
    <thead>{movement ? <>
      <tr>
        {prices && <th colSpan={2}>ثمن النسخة</th>}
        <th rowSpan={2}>المرسل</th><th colSpan={2}>المستند الذي ورد منه</th>
        <th rowSpan={2}>كيفية إخراجه</th><th colSpan={2}>مستند الإخراج</th>
        <th rowSpan={2}>ملاحظات</th><th rowSpan={2}>رقم التصنيف</th>
      </tr>
      <tr>{prices && <><th>فلس</th><th>دينار</th></>}<th>رقم</th><th>تاريخ</th><th>رقم</th><th>تاريخ</th></tr>
    </> : <tr>{["الرقم المتسلسل","المؤلف","الكتاب","الجزء","الطبعة","مجلد","غير مجلد","الناشر وعنوانه","تاريخ النشر"]
      .map((header) => <th key={header}>{header}</th>)}</tr>}</thead>
    <tbody>{entries.map((row) => movement ? <tr key={row.serial}>
      {prices && <><td>{row.fils}</td><td>{row.dinars}</td></>}
      <td>{row.sender}</td><td>{row.incomingNumber}</td><td>{row.incomingDate}</td><td>{row.outgoingMethod}</td>
      <td>{row.outgoingNumber}</td><td>{row.outgoingDate}</td><td>{row.notes}</td><td>{row.classification}</td>
    </tr> : <tr key={row.serial}><td>{row.serial}</td><td>{row.author}</td><td>{row.title}</td><td>{row.part}</td><td>{row.edition}</td>
      <td>{row.binding === "bound" ? "✓" : ""}</td><td>{row.binding === "unbound" ? "✓" : ""}</td><td>{row.publisher}</td><td>{row.publication}</td>
    </tr>)}</tbody>
  </table>;
}

function LibraryPrint({ entries, schoolName, prices, onFinish }: {
  entries: PrintableEntry[]; schoolName: string; prices: boolean; onFinish: () => void;
}) {
  useEffect(() => {
    window.addEventListener("afterprint", onFinish, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", onFinish); };
  }, [onFinish]);
  const pages = Array.from({ length: Math.ceil(entries.length / 12) }, (_, index) => entries.slice(index * 12, index * 12 + 12));
  return createPortal(<article id="directorate-print" className="stock-landscape library-print" dir="rtl">
    {pages.map((rows, index) => [false, true].map((movement) =>
      <section key={index + "/" + movement} className="library-print-page">
        <header><div><p>المملكة الأردنية الهاشمية</p><p>{ministryName}</p>
          <h1>سجل المكتبة{movement ? " — المستندات والتصنيف" : ""}</h1><p>المدرسة {schoolName}</p>
          <p>القيود من {rows[0].serial} إلى {rows[rows.length - 1].serial}</p></div></header>
        <LibraryTable entries={rows} movement={movement} prices={prices} />
      </section>))}
  </article>, document.body);
}

function matching<T extends PrintableEntry>(rows: T[], search: string) {
  const term = search.trim().toLowerCase();
  return rows.filter((row) => [row.serial, row.title, row.author, row.classification].some((value) => String(value).toLowerCase().includes(term)))
    .sort((a, b) => a.serial - b.serial);
}

export default function LibraryRegister({ userId, schoolName }: { userId: string; schoolName: string }) {
  return <SchoolLibrary key={userId} {...{ userId, schoolName }} />;
}

function SchoolLibrary({ userId, schoolName }: { userId: string; schoolName: string }) {
  const key = libraryStorageKey(userId);
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<LibraryEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const [pendingId, setPendingId] = useState<string>();
  useEffect(() => {
    let active = true;
    void lanLoad<LibraryEntry[]>(key, []).then((data) => {
      if (active) { setEntries(Array.isArray(data) ? data : []); setLoaded(true); }
    });
    void Promise.resolve(supabase.from("inventory_members").select("school_code").eq("user_id", userId).maybeSingle())
      .then(({ data }) => { if (active) setCanSend(!!data?.school_code); }).catch(() => {});
    return () => { active = false; };
  }, [key, userId]);
  useLanSync([key], (_key, data) => { if (Array.isArray(data)) setEntries(data); });

  async function save(next: LibraryEntry[]) {
    try {
      await lanSave(key, next);
      setEntries(next);
      setPendingId(undefined);
      setDeleting("");
      setEditing(null);
      setNotice("تم حفظ سجل المكتبة.");
      return true;
    } catch {
      setNotice("تعذر حفظ سجل المكتبة على الجهاز.");
      return false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const serial = Number(values.get("serial"));
    const prior = editing === "new" ? null : editing;
    if (entries.some((row) => row.serial === serial && row.id !== prior?.id)) {
      setNotice("الرقم المتسلسل موجود مسبقًا.");
      return;
    }
    const fields = Object.fromEntries([...values.keys()].map((field) => [field, String(values.get(field) ?? "").trim()]));
    if (!fields.title || !Number.isSafeInteger(serial) || serial < 1) return;
    const row = { ...fields, serial, id: prior?.id ?? crypto.randomUUID() } as LibraryEntry;
    void save(prior ? entries.map((entry) => entry.id === row.id ? row : entry) : [...entries, row]).then((saved) => {
      if (!prior && saved) {
        try {
          enqueueRegisterPages(userId, [{ category: "library", page: row.serial, name: row.title, unit: "نسخة",
            balance: 1, existing: row.outgoingNumber || row.outgoingDate ? 0 : 1 }], false);
          void flushRegisterPages(userId).catch(() => {});
        } catch {}
      }
    });
  }

  async function removeBook(row: LibraryEntry) {
    if (!await save(entries.filter((entry) => entry.id !== row.id))) return;
    try {
      enqueueRegisterDeletion(userId, "library", row.serial);
      void flushRegisterPages(userId).catch(() => {});
    } catch {
      setNotice("أعد إرسال السجلات الحالية لمزامنة الحذف مع المديرية.");
    }
  }

  async function send() {
    if (sending) return;
    setSending(true);
    const id = pendingId ?? crypto.randomUUID();
    setPendingId(id);
    try {
      const { error } = await supabase.rpc("send_school_library", { p_id: id, p_entries: entries.map(publicLibraryEntry) });
      if (error) throw error;
      setPendingId(undefined);
      setNotice("تم إرسال سجل المكتبة إلى المديرية.");
    } catch {
      setNotice("تعذر إرسال السجل. تحقق من اتصال الإنترنت وتحديث خدمة المديرية ثم أعد المحاولة.");
    } finally {
      setSending(false);
    }
  }

  const visible = matching(entries, search);
  return <section className="space-y-4 rounded-xl border bg-card p-4">
    <h2 className="flex items-center gap-2 text-xl font-bold"><BookOpen size={20} /> سجل المكتبة</h2>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!loaded || sending} onClick={() => setEditing("new")}>إضافة كتاب</Button>
      <Button variant="outline" disabled={!entries.length} onClick={() => setPrinting(true)}><Printer size={16} className="me-2" />طباعة سجل المكتبة</Button>
      {canSend && <Button variant="outline" disabled={sending || !loaded} onClick={() => void send()}>{sending ? "جارٍ إرسال السجل…" : "إرسال سجل المكتبة للمديرية"}</Button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {editing && <EntryForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? undefined : editing}
      nextSerial={Math.max(0, ...entries.map((row) => row.serial)) + 1} onSubmit={submit} onCancel={() => setEditing(null)} />}
    <label className="block text-sm">بحث بالكتاب أو المؤلف أو التصنيف
      <Input value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>
    {!loaded ? <p>جارٍ تحميل السجل…</p> : visible.length === 0 ? <p>ما في قيود مطابقة.</p> : <div className="overflow-x-auto">
      <table className="stock-register-table w-full text-sm">
        <thead><tr>{["الرقم", "الكتاب", "المؤلف", "التصنيف", "الإجراءات"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{visible.map((row) => <tr key={row.id}><td>{row.serial}</td><td>{row.title}</td><td>{row.author}</td><td>{row.classification}</td>
          <td><div className="flex justify-center gap-2">
            <Button size="sm" variant="outline" disabled={sending} onClick={() => setEditing(row)}>عرض أو تعديل</Button>
            {deleting === row.id ? <>
              <Button size="sm" variant="destructive" disabled={sending} onClick={() => void removeBook(row)}>تأكيد الحذف</Button>
              <Button size="sm" variant="ghost" onClick={() => setDeleting("")}>إلغاء</Button>
            </> : <Button size="sm" variant="ghost" disabled={sending} onClick={() => setDeleting(row.id)}>حذف</Button>}
          </div></td></tr>)}</tbody>
      </table></div>}
    {printing && <LibraryPrint entries={matching(entries, "")} schoolName={schoolName} prices onFinish={() => setPrinting(false)} />}
  </section>;
}

function EntryForm({ item, nextSerial, onSubmit, onCancel }: {
  item?: LibraryEntry; nextSerial: number; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void;
}) {
  return <form className="space-y-3 rounded-lg border bg-background p-4" onSubmit={onSubmit}>
    <div className="grid gap-3 md:grid-cols-3">
      <label className="text-sm">الرقم المتسلسل<Input name="serial" type="number" min={1} max={1000000000} required defaultValue={item?.serial ?? nextSerial} /></label>
      {Object.entries(detailsFields).map(([field, label]) => <label key={field} className="text-sm">{label}
        <Input name={field} required={field === "title"} defaultValue={item?.[field as keyof typeof detailsFields]} maxLength={250} />
      </label>)}
      <label className="text-sm">التجليد<select name="binding" className="block h-10 w-full rounded-md border bg-background px-3" defaultValue={item?.binding ?? ""}>
        <option value="">غير محدد</option><option value="bound">مجلد</option><option value="unbound">غير مجلد</option>
      </select></label>
      <label className="text-sm">ثمن النسخة — دينار<Input name="dinars" type="number" min={0} max={1000000000} defaultValue={item?.dinars} /></label>
      <label className="text-sm">ثمن النسخة — فلس<Input name="fils" type="number" min={0} max={999} defaultValue={item?.fils} /></label>
      {Object.entries(movementFields).map(([field, label]) => <label key={field} className="text-sm">{label}
        <Input name={field} type={field.endsWith("Date") ? "date" : "text"} defaultValue={item?.[field as keyof typeof movementFields]} maxLength={field === "notes" ? 600 : 250} />
      </label>)}
    </div>
    <div className="flex gap-2"><Button>حفظ القيد</Button><Button variant="outline" type="button" onClick={onCancel}>إلغاء</Button></div>
  </form>;
}

export function DirectorateLibrary({ school, schoolName, canRemove = false }: { school: string; schoolName: string; canRemove?: boolean }) {
  const [data, setData] = useState<{ rows: SharedLibraryEntry[]; date: string; id: string } | null>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let active = true;
    setError(false);
    void Promise.resolve(supabase.rpc("get_school_library", { p_school: school })).then(({ data: result, error: failure }) => {
      if (!active) return;
      if (failure) setError(true);
      else setData(result?.[0] ? { rows: result[0].items as SharedLibraryEntry[], date: result[0].created_at, id: result[0].id } : null);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [school, revision]);
  const rows = matching(data?.rows ?? [], search);
  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <h3 className="font-bold">سجل المكتبة — {schoolName}</h3>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setRevision(revision + 1)}>تحديث السجل</Button>
      <Button variant="outline" disabled={!data?.rows.length} onClick={() => setPrinting(true)}>طباعة سجل المكتبة</Button>
      {canRemove && data?.id && <RemoveSchoolReportButton key={data.id} report={data.id} {...{ school, schoolName }}
        date={new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" }).format(new Date(data.date))}
        onRemoved={() => { setData(undefined); setRevision((value) => value + 1); }} />}
    </div>
    {error ? <p role="alert">تعذر تحميل سجل المكتبة.</p> : data === undefined ? <p>جارٍ التحميل…</p> :
      !data ? <p>المدرسة لسه ما أرسلت سجل المكتبة.</p> : <>
        <p className="text-sm">آخر إرسال {new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeZone: "Asia/Amman" }).format(new Date(data.date))}</p>
        <StatisticsChart title="إحصائيات مكتبة المدرسة" unit="كتاب" rows={[
          { name: "إجمالي الكتب", value: data.rows.length },
          { name: "كتب مسجّل إخراجها", value: data.rows.filter((entry) => entry.outgoingNumber || entry.outgoingDate).length },
          { name: "كتب دون إخراج مسجّل", value: data.rows.filter((entry) => !entry.outgoingNumber && !entry.outgoingDate).length },
        ]} />
        <label className="block text-sm">بحث بالكتاب أو المؤلف أو التصنيف<Input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {rows.length ? <><div className="overflow-x-auto"><LibraryTable entries={rows} /></div>
          <details><summary className="cursor-pointer font-medium">الوارد والإخراج والتصنيف</summary><div className="overflow-x-auto"><LibraryTable entries={rows} movement /></div></details></> :
          <p>ما في قيود مطابقة.</p>}
      </>}
    {printing && data && <LibraryPrint entries={matching(data.rows, "")} schoolName={schoolName} prices={false} onFinish={() => setPrinting(false)} />}
  </section>;
}
