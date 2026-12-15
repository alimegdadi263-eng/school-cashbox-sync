import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

const titles: Record<string, string> = {
  "8": "كشف حاجة المدرسة من الأثاث",
  "9": "كشف حاجة مدارس المديرية من أثاث الموازنة",
  "11": "نموذج طلب صرف لوازم",
  "12": "نموذج تسلّم وتسليم العهدة",
  "13": "كشف بالمواد المراد إتلافها (المكتبة)",
  "14": "قائمة إتلاف لوازم مدرسية",
  "16": "التسلّم والتسليم لمحتويات سجل الرخص والوصولات",
  "18": "نموذج متابعة قضايا السرقات",
  "19": "قرار الإحالة",
  "20": "جدول تفريغ العروض",
  "21": "استدراج عروض",
  "22": "طلب موافقة شراء",
  "23": "كشف المواد المستهلكة",
  "24": "نموذج جرد مستودعات المدارس (لوازم)",
  "25": "نموذج نواقص العهدة",
  "27": "نموذج نواقص كتب المكتبات",
  "28": "كشف تسليم طلاب المرحلة الأساسية للكتب المدرسية",
  "30": "نموذج تسلّم وتسليم عهدة كتب المكتبات",
  "31": "نموذج زوائد العهدة للسجل",
  "32": "نموذج طلب الحاجات الفعلية للمدارس من الكتب المدرسية",
  "33": "نموذج التسلّم والتسليم (الكتب المدرسية)",
  "34": "نموذج نواقص الكتب المدرسية",
  "35": "طلب الكتب المدرسية والأدلة (للمشرفين)",
  "36": "كشف مبيعات كتب مدرسية للمرحلة الثانوية",
  "38": "نموذج إعداد الكتب المدرسية المخرجة على المعلمين",
  "39": "محضر جرد الكتب المدرسية",
  "40": "بيع الكتب المدرسية للمدارس الخاصة",
  "41": "بيع الكتب المدرسية في مركز بيع الكتب المدرسية",
  "42": "يومية مبيعات مركز بيع الكتب المدرسية",
  "43": "كشف الكتب المراد إتلافها في المدرسة",
  "44": "كشف الكتب المراد إتلافها في المديرية",
  "45": "صرفيات سيارات المديرية",
  "46": "طلب تأمين سيارة لمهمة رسمية",
  "47": "كشف التصاريح",
  "48": "تسلّم وتسليم المركبة",
  "49": "كشف صرفيات سيارة من المحروقات",
  "50": "كشف إصلاحات المركبة",
  "51": "طلب صيانة وتصليح",
  "52": "سجل الرحلات اليومية الداخلية والخارجية",
};
const namedFiles: Record<string, string> = {
  "بيع الكتب للمدارس الخاصة": "40",
  "طلب موافقة شراء": "22",
  "قائمة اتلاف لوازم مدرسية": "14",
  "نواقص كتب المكتبات": "27",
};
const bucket = supabase.storage.from("directorate-supply-forms");

async function downloadForm(path: string, title: string) {
  const { data, error } = await bucket.download(path);
  if (error) throw error;
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = title + ".doc";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function identify(name: string) {
  const base = name.replace(/\.doc$/i, "");
  const number = /^QF[ -]*72-4-(\d+)/i.exec(base)?.[1];
  return number ?? namedFiles[base];
}

function formTitle(key: string) {
  const number = identify(key);
  if (!number || !titles[number]) return;
  return titles[number] + (key.endsWith("-alternate.doc") ? " (نسخة إضافية)" : "");
}

export default function DirectorateSupplyForms({ directorate, downloadOnly = false }: { directorate: string; downloadOnly?: boolean }) {
  const [files, setFiles] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [sending, setSending] = useState<{ key: string; title: string }>();
  const [schools, setSchools] = useState<{ code: string; name: string }[]>();
  const [recipient, setRecipient] = useState("");
  const [sendBusy, setSendBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (sending && !schools) {
      void Promise.resolve(supabase.from("inventory_schools").select("code,name").eq("directorate_code", directorate).order("name"))
        .then(({ data, error }) => {
          if (!active) return;
          if (error) setMessage("تعذر تحميل قائمة المدارس.");
          else setSchools(data ?? []);
        }, () => { if (active) setMessage("تعذر تحميل قائمة المدارس."); });
    }
    return () => { active = false; };
  }, [directorate, sending, schools]);

  useEffect(() => {
    let active = true;
    void bucket.list(directorate, { limit: 100 }).then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage("تعذر تحميل نماذج اللوازم.");
      else setFiles(data.map(({ name }) => name));
    }, () => { if (active) setMessage("تعذر تحميل نماذج اللوازم."); });
    return () => { active = false; };
  }, [directorate, revision]);

  async function importForms(selected: File[]) {
    if (busy || !selected.length) return;
    setBusy(true);
    setMessage("");
    const recognized = new Map<string, File>();
    for (const file of selected) {
      const number = identify(file.name);
      if (number && titles[number] && /\.doc$/i.test(file.name)) {
        const alternate = !/^QF/i.test(file.name) && number !== "40";
        const key = "QF72-4-" + number + (alternate ? "-alternate" : "") + ".doc";
        recognized.set(key, file);
      }
    }
    let uploaded = 0;
    let failed = 0;
    try {
      for (const [key, file] of recognized) {
        if (files.includes(key)) continue;
        const { error } = await bucket.upload(directorate + "/" + key, file, { contentType: "application/msword" });
        if (error) failed++;
        else uploaded++;
      }
      setMessage("تم رفع " + uploaded + " نموذج." + (failed ? " تعذر رفع " + failed + " نموذج." : ""));
    } catch {
      setMessage("انقطع الاتصال أثناء رفع النماذج. حدّث القائمة قبل المحاولة مرة ثانية.");
    } finally {
      setBusy(false);
      setRevision((current) => current + 1);
    }
  }

  async function download(key: string, title: string) {
    setMessage("");
    try {
      await downloadForm(directorate + "/" + key, title);
    } catch { setMessage("تعذر تنزيل النموذج. حاول مرة ثانية."); }
  }

  async function send() {
    if (!sending || !recipient || sendBusy || !schools?.length) return;
    const school = schools.find(({ code }) => recipient === "school:" + code);
    const destination = recipient === "all" ? "كل مدارس المديرية" : school?.name;
    if (!destination || !window.confirm("هل تريد إرسال «" + sending.title + "» إلى " + destination + "؟")) return;
    setSendBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.rpc("send_directorate_supply_form", {
        p_filename: sending.key, p_school: school?.code ?? null,
      });
      if (error) throw error;
      setMessage(data ? "تم إرسال النموذج إلى " + data + " مدرسة." : "النموذج سبق إرساله إلى المستلمين المحددين.");
      setSending(undefined);
    } catch { setMessage("تعذر إرسال النموذج. حاول مرة ثانية."); }
    finally { setSendBusy(false); }
  }

  const rows = files.flatMap((key) => {
    const number = identify(key);
    if (!number || !titles[number]) return [];
    const title = formTitle(key);
    return title?.includes(filter.trim()) ? [{ key, title, number }] : [];
  }).sort((a, b) => Number(a.number) - Number(b.number));
  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <h3 className="text-lg font-bold">نماذج اللوازم</h3>
    <div className="flex flex-wrap items-end gap-4">
      <label className="text-sm">البحث باسم النموذج<Input value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
      {!downloadOnly && <label className="text-sm">رفع ملفات Word الأصلية
        <Input type="file" accept=".doc" multiple disabled={busy} onChange={(event) => {
          void importForms(Array.from(event.target.files ?? []));
          event.target.value = "";
        }} />
      </label>}
    </div>
    {busy && <p role="status">جارٍ رفع النماذج…</p>}
    {message && <p role="status">{message}</p>}
    {sending && <form className="space-y-3 rounded-lg border p-3" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <h4 className="font-semibold">إرسال {sending.title}</h4>
      <label className="block text-sm">المستلم
        <select className="block w-full rounded border bg-background p-2 sm:max-w-md" value={recipient}
          disabled={sendBusy || !schools?.length} onChange={(event) => setRecipient(event.target.value)} required>
          <option value="">اختر المستلم</option>
          <option value="all">كل مدارس المديرية</option>
          {schools?.map(({ code, name }) => <option key={code} value={"school:" + code}>{name}</option>)}
        </select>
      </label>
      <div className="flex gap-2"><Button disabled={sendBusy || !recipient}>{sendBusy ? "جارٍ الإرسال…" : "إرسال النموذج"}</Button>
        <Button type="button" variant="outline" disabled={sendBusy} onClick={() => setSending(undefined)}>إلغاء</Button></div>
    </form>}
    {rows.length ? <ul className="divide-y rounded-lg border">
      {rows.map(({ key, title }) => <li key={key} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <span>{title}</span><div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void download(key, title)}>تنزيل Word</Button>
          {!downloadOnly && <Button size="sm" disabled={sendBusy} onClick={() => { setRecipient(""); setMessage(""); setSending({ key, title }); }}>إرسال</Button>}
        </div>
      </li>)}
    </ul> : <p>{filter ? "لا توجد نماذج مطابقة." : "لا توجد نماذج مرفوعة بعد."}</p>}
  </section>;
}

export function SchoolSupplyFormInbox({ school }: { school: string }) {
  const [files, setFiles] = useState<{ object_path: string; sent_at: string }[]>();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from("school_supply_form_deliveries").select("object_path,sent_at")
      .eq("school_code", school).order("sent_at", { ascending: false }).order("object_path"))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage("تعذر تحميل النماذج الواردة.");
        else setFiles(data ?? []);
      }, () => { if (active) setMessage("تعذر تحميل النماذج الواردة."); });
    return () => { active = false; };
  }, [school, revision]);

  return <details className="space-y-3 rounded-xl border bg-white p-4">
    <summary className="cursor-pointer font-semibold">نماذج واردة من المديرية {files?.length ? "(" + files.length + ")" : ""}</summary>
    <Button size="sm" variant="outline" onClick={() => { setMessage(""); setRevision((value) => value + 1); }}>تحديث النماذج</Button>
    {message && <p role="status">{message}</p>}
    {files?.length ? <ul className="divide-y">
      {files.map(({ object_path, sent_at }) => {
        const key = object_path.split("/").at(-1) ?? "";
        const title = formTitle(key) ?? "نموذج لوازم";
        return <li key={object_path} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span>{title} · {new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeZone: "Asia/Amman" }).format(new Date(sent_at))}</span>
          <Button size="sm" variant="outline" onClick={() => {
            setMessage("");
            void downloadForm(object_path, title).catch(() => setMessage("تعذر تنزيل النموذج."));
          }}>تنزيل Word</Button>
        </li>;
      })}
    </ul> : files && <p>ما في نماذج واردة.</p>}
  </details>;
}
