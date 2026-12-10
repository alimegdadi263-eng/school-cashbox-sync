import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ammanDate } from "@/lib/directorateSupplies";
import templateUrl from "@/assets/directorate-circular-template.docx?url";

const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const singleLineFields = { NUMBER: "الرقم", DATE: "التاريخ", CORRESPONDING: "الموافق", SUBJECT: "الموضوع" } as const;

function fillWordXml(source: string, fields: Record<string, string>) {
  const xml = new DOMParser().parseFromString(source, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Invalid circular template");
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

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const read = (key: string) => String(values.get(key) ?? "").trim();
    const date = read("DATE");
    const [year, month, day] = date.split("-");
    const fields = {
      NUMBER: read("NUMBER"), DATE: [day, month, year].join("/"), YEAR: year,
      CORRESPONDING: read("CORRESPONDING"), SUBJECT: read("SUBJECT"), BODY: read("BODY"),
      COPIES: read("COPIES").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => "نسخة / " + line).join("\n"),
    };
    if (!fields.NUMBER || !fields.SUBJECT || !fields.BODY || !year || !month || !day) {
      setError("أكمل الرقم والتاريخ والموضوع ونص التعميم.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [{ default: JSZip }, response] = await Promise.all([import("jszip"), fetch(templateUrl)]);
      if (!response.ok) throw new Error("Circular template unavailable");
      const zip = await JSZip.loadAsync(await response.arrayBuffer());
      for (const path of ["word/document.xml", "word/header2.xml"]) {
        const part = zip.file(path);
        if (!part) throw new Error("Circular template part unavailable");
        zip.file(path, fillWordXml(await part.async("string"), fields));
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
      setError("تعذر تجهيز ملف التعميم. حاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <h3 className="text-lg font-bold">نموذج التعميم</h3>
    <form onSubmit={download} className="grid gap-3 sm:grid-cols-2">
      {Object.entries(singleLineFields).map(([key, label]) => <label key={key} className="text-sm">{label}
        <Input name={key} type={key === "DATE" ? "date" : "text"} defaultValue={key === "DATE" ? ammanDate() : undefined}
          maxLength={key === "SUBJECT" ? 200 : 60} required={key !== "CORRESPONDING"} disabled={busy} />
      </label>)}
      <label className="text-sm sm:col-span-2">النص بعد التحية<Textarea name="BODY" rows={6} maxLength={6000} required disabled={busy} /></label>
      <label className="text-sm sm:col-span-2">نسخة / (جهة في كل سطر)<Textarea name="COPIES" rows={3} maxLength={1000} disabled={busy} /></label>
      <div><Button disabled={busy}>{busy ? "جارٍ تجهيز التعميم…" : "تنزيل التعميم للطباعة من Word"}</Button></div>
      {error && <p role="alert" className="text-sm sm:col-span-2">{error}</p>}
    </form>
  </section>;
}
