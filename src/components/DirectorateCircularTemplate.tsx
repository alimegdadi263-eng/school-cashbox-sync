import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ammanDate } from "@/lib/directorateSupplies";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import templateUrl from "@/assets/directorate-circular-template.docx?url";

const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const singleLineFields = { NUMBER: "الرقم", SUBJECT: "الموضوع" } as const;
type Draft = Database["public"]["Tables"]["directorate_circular_drafts"]["Row"];

const hijriFormatter = new Intl.DateTimeFormat("ar-SA-u-ca-islamic", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

function correspondingHijriDate(date: string) {
  const day = new Date(date + "T12:00:00Z");
  return Number.isNaN(day.getTime()) ? "" : hijriFormatter.format(day);
}

function fillWordXml(source: string, fields: Record<string, string>) {
  const xml = new DOMParser().parseFromString(source, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Invalid circular template");
  if (fields.SCHOOLHEADING) {
    const paragraph = Array.from(xml.getElementsByTagNameNS(wordNamespace, "p"))
      .find((entry) => entry.textContent?.includes("معالي وزير التربية والتعليم"));
    if (!paragraph) throw new Error("Circular recipient paragraph unavailable");
    const [first, ...rest] = Array.from(paragraph.getElementsByTagNameNS(wordNamespace, "t"));
    first.textContent = "{{SCHOOLHEADING}}";
    rest.forEach((node) => node.remove());
  }
  for (const node of Array.from(xml.getElementsByTagNameNS(wordNamespace, "t"))) {
    const original = node.textContent ?? "";
    const value = original.replace(/\{\{([A-Z]+)\}\}/g, (token, key: string) => fields[key] ?? token);
    if (value === original) continue;
    const [first, ...remaining] = value.split("\n");
    node.textContent = first;
    node.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    let tail = node;
    for (const line of remaining) {
      const lineBreak = xml.createElementNS(wordNamespace, "w:br");
      const text = node.cloneNode(false) as Element;
      text.textContent = line;
      tail.after(lineBreak, text);
      tail = text;
    }
  }
  return new XMLSerializer().serializeToString(xml);
}

export default function DirectorateCircularTemplate() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftError, setDraftError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [date, setDate] = useState(ammanDate);
  const selected = drafts.find((draft) => draft.id === selectedId);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from("directorate_circular_drafts").select("*").order("updated_at", { ascending: false }))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setDraftError("تعذر تحميل التعاميم المحفوظة.");
        else setDrafts((current) => [...current, ...data.filter((draft) => !current.some((entry) => entry.id === draft.id))]);
      }).catch(() => { if (active) setDraftError("تعذر تحميل التعاميم المحفوظة."); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const read = (key: string) => String(values.get(key) ?? "").trim();
    const date = read("DATE");
    const [year, month, day] = date.split("-");
    const audience = read("audience") === "schools" ? "schools" : "ministry";
    const entry = {
      audience, number: read("NUMBER"), circular_date: date, corresponding: correspondingHijriDate(date),
      subject: read("SUBJECT"), body: read("BODY"), copies: read("COPIES"),
    } satisfies Database["public"]["Tables"]["directorate_circular_drafts"]["Insert"];
    const fields = {
      NUMBER: entry.number, DATE: [day, month, year].join("/"),
      CORRESPONDING: entry.corresponding, SUBJECT: entry.subject, BODY: entry.body,
      COPIES: entry.copies.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => "نسخة / " + line).join("\n"),
    };
    if (!fields.NUMBER || !fields.SUBJECT || !fields.BODY || !year || !month || !day || !entry.corresponding) {
      setError("أكمل الرقم والتاريخ والموضوع ونص التعميم.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const saving = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "save";
    try {
      if (saving) {
        const table = supabase.from("directorate_circular_drafts");
        const query = selectedId ? table.update({ ...entry, updated_at: new Date().toISOString() }).eq("id", selectedId) : table.insert(entry);
        const { data, error } = await query.select().single();
        if (error || !data) throw error;
        setDrafts((previous) => [data, ...previous.filter((draft) => draft.id !== data.id)]);
        setSelectedId(data.id);
        setNotice("تم حفظ التعميم.");
        return;
      }
      const [{ default: JSZip }, response] = await Promise.all([import("jszip"), fetch(templateUrl)]);
      if (!response.ok) throw new Error("Circular template unavailable");
      const zip = await JSZip.loadAsync(await response.arrayBuffer());
      for (const path of ["word/document.xml", "word/header2.xml"]) {
        const part = zip.file(path);
        if (!part) throw new Error("Circular template part unavailable");
        const replacements: Record<string, string> = path === "word/document.xml" && audience === "schools"
          ? { ...fields, SCHOOLHEADING: `تعميم رقم (${entry.number}) لعام ${year}\nمديري ومديرات المدارس الحكومية المحترمين` }
          : fields;
        zip.file(path, fillWordXml(await part.async("string"), replacements));
      }
      const file = await zip.generateAsync({
        type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "تعميم-" + fields.NUMBER.replace(/[<>:"/\\|?*]/g, "-") + ".docx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(saving ? "تعذر حفظ التعميم. حاول مرة ثانية." : "تعذر تجهيز ملف التعميم. حاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <h3 className="text-lg font-bold">نموذج التعميم</h3>
    <label className="block text-sm">التعاميم المحفوظة
      <select className="mt-1 block w-full rounded-md border bg-background p-2" disabled={busy} value={selectedId} onChange={(event) => {
        const id = event.target.value;
        setSelectedId(id);
        setDate(drafts.find((draft) => draft.id === id)?.circular_date ?? ammanDate());
        setError("");
        setNotice("");
      }}>
        <option value="">تعميم جديد</option>
        {drafts.map((draft) => <option key={draft.id} value={draft.id}>{draft.number} · {draft.subject} · {draft.circular_date}</option>)}
      </select>
    </label>
    {draftError && <p role="alert" className="text-sm">{draftError}</p>}
    <form key={selectedId} onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">نوع التعميم
        <select name="audience" defaultValue={selected?.audience || "ministry"} disabled={busy} className="mt-1 block w-full rounded-md border bg-background p-2">
          <option value="ministry">تعميم الوزارة</option>
          <option value="schools">تعميم المدارس</option>
        </select>
      </label>
      <label className="text-sm">التاريخ الميلادي
        <Input name="DATE" type="date" value={date} onChange={(event) => setDate(event.target.value)} required disabled={busy} />
      </label>
      <label className="text-sm">الموافق بالهجري
        <Input value={correspondingHijriDate(date)} readOnly />
      </label>
      {Object.entries(singleLineFields).map(([key, label]) => <label key={key} className="text-sm">{label}
        <Input name={key} defaultValue={key === "NUMBER" ? selected?.number : selected?.subject}
          maxLength={key === "SUBJECT" ? 200 : 60} required disabled={busy} />
      </label>)}
      <label className="text-sm sm:col-span-2">النص بعد التحية<Textarea name="BODY" rows={6} maxLength={6000} required disabled={busy} defaultValue={selected?.body} /></label>
      <label className="text-sm sm:col-span-2">نسخة / (جهة في كل سطر)<Textarea name="COPIES" rows={3} maxLength={1000} disabled={busy} defaultValue={selected?.copies} /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button value="save" disabled={busy}>حفظ التعميم</Button>
        <Button value="download" variant="outline" disabled={busy}>تنزيل التعميم للطباعة من Word</Button>
      </div>
      {notice && <p role="status" className="text-sm sm:col-span-2">{notice}</p>}
      {error && <p role="alert" className="text-sm sm:col-span-2">{error}</p>}
    </form>
  </section>;
}
