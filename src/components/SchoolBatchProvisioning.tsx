import { useState } from "react";
import { saveAs } from "file-saver";
import PizZip from "pizzip";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type School = { name: string; national_number: string | null };
type Created = { status: "created"; school: string; number: string; temporary_password: string };
type Response = Created | { status: "already_linked" };
type RotationCard = Omit<Created, "status">;

const passwordAlphabet = "ABCDEFGHJKLMabcdefghjkmn23456789";
const latinInitials: Record<string, string> = {
  ا: "A", ب: "B", ت: "T", ث: "T", ج: "J", ح: "H", خ: "K", د: "D", ذ: "D",
  ر: "R", ز: "Z", س: "S", ش: "S", ص: "S", ض: "D", ط: "T", ظ: "Z", ع: "A",
  غ: "G", ف: "F", ق: "Q", ك: "K", ل: "L", م: "M", ن: "N", ه: "H",
  و: "W", ي: "Y", ى: "Y", ة: "T", ء: "A",
};

function schoolPasswordPrefix(name: string) {
  return Array.from(name.normalize("NFD").replace(/\p{M}/gu, "").matchAll(/\p{L}/gu), ([letter]) =>
    latinInitials[letter] ?? (/^[A-Za-z]$/.test(letter) ? letter.toUpperCase() : "X"),
  ).slice(0, 2).join("").padEnd(2, "X");
}

function replacementCard(school: School): RotationCard {
  const number = school.national_number!;
  const prefix = schoolPasswordPrefix(school.name);
  let suffix: string;
  do {
    suffix = Array.from(crypto.getRandomValues(new Uint8Array(10)), (value) => passwordAlphabet[value & 31]).join("");
  } while (!/[A-Z]/.test(suffix) || !/[a-z]/.test(suffix) || !/[2-9]/.test(suffix) || suffix.includes(number));
  return { number, school: school.name, temporary_password: prefix + suffix };
}

function downloadCards(cards: RotationCard[], name: string, pending = false) {
  const zip = new PizZip();
  for (const card of cards) {
    zip.file(card.number + ".txt", "\uFEFF" + [
      card.school, "اسم المستخدم: " + card.number, "كلمة المرور المؤقتة: " + card.temporary_password,
      pending ? "نسخة احتياطية للمدير. تأكد من نجاح التبديل قبل تسليم البطاقة." :
        "استخدم نسخة ويندوز 3.0.67 أو أحدث، ثم غيّر كلمة المرور بعد تسجيل الدخول.",
    ].join("\r\n"));
  }
  saveAs(zip.generate({ type: "blob", compression: "DEFLATE" }), name + ".zip");
}

export default function SchoolBatchProvisioning({ directory }: { directory: School[] }) {
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [created, setCreated] = useState<Created[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [armed, setArmed] = useState(false);

  async function run() {
    if (working || !armed) return;
    setArmed(false);
    setWorking(true);
    setFailed([]);
    let skipped = 0;
    const list = directory.filter((school) => school.national_number);
    try {
      for (const [index, school] of list.entries()) {
        setProgress("جارٍ تجهيز " + (index + 1) + " من " + list.length);
        try {
          const { data, error } = await supabase.functions.invoke<Response>("provision-school-batch", {
            body: { national_number: school.national_number },
          });
          if (error || !data) throw error ?? new Error("Missing result");
          if (data.status === "created") setCreated((current) => [...current, data]);
          else skipped += 1;
        } catch {
          setFailed((current) => [...current, school.name]);
          if (index === 0) {
            setProgress("تعذر بدء الإنشاء. تحقق من نشر الخدمة وصلاحية حساب مدير النظام.");
            return;
          }
        }
      }
      setProgress("انتهت المحاولة. الحسابات المرتبطة مسبقًا " + skipped);
    } finally {
      setWorking(false);
    }
  }

  function download() {
    const zip = new PizZip();
    for (const school of created) {
      zip.file(school.number + ".txt", "\uFEFF" + [
        school.school, "اسم المستخدم: " + school.number, "كلمة المرور المؤقتة: " + school.temporary_password,
        "استخدم نسخة ويندوز 3.0.67 أو أحدث، ثم غيّر كلمة المرور بعد تسجيل الدخول.",
      ].join("\r\n"));
    }
    saveAs(zip.generate({ type: "blob", compression: "DEFLATE" }), "school-login-cards-private.zip");
  }

  if (!directory.some((school) => school.national_number)) return null;
  return <section className="space-y-3 rounded-lg border p-4">
    <h3 className="font-semibold">تجهيز حسابات مدارس الدليل</h3>
    <p className="text-sm">ينشئ حسابًا لكل رقم غير مربوط. احفظ بطاقات الدخول قبل مغادرة الصفحة، وسلّم لكل مدرسة بطاقتها فقط.</p>
    <div className="flex flex-wrap gap-2">
      {armed ? <><Button disabled={working} onClick={() => void run()}>تأكيد إنشاء الحسابات غير المربوطة</Button>
        <Button variant="outline" onClick={() => setArmed(false)}>إلغاء</Button></> :
        <Button disabled={working} onClick={() => setArmed(true)}>تجهيز الحسابات</Button>}
      {created.length > 0 && <Button type="button" variant="outline" onClick={download}>تنزيل بطاقات الدخول ({created.length})</Button>}
    </div>
    {progress && <p role="status">{progress}</p>}
    <SchoolPasswordRotation directory={directory} />
    {failed.length > 0 && <details><summary>تعذر تجهيز {failed.length} مدرسة</summary>
      <ul>{failed.map((name) => <li key={name}>{name}</li>)}</ul>
    </details>}
  </section>;
}

function SchoolPasswordRotation({ directory }: { directory: School[] }) {
  const [cards, setCards] = useState<RotationCard[]>([]);
  const [saved, setSaved] = useState(false);
  const [done, setDone] = useState<RotationCard[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function rotate() {
    if (!saved || busy) return;
    const pending = cards.filter((card) => !done.some((entry) => entry.number === card.number) && !skipped.includes(card.number));
    setBusy(true);
    setFailed([]);
    try {
      for (const [index, card] of pending.entries()) {
        setStatus("جارٍ تبديل " + (index + 1) + " من " + pending.length);
        try {
          const { data, error } = await supabase.functions.invoke<{ status: "rotated" | "skipped" }>("provision-school-batch", {
            body: { action: "rotate", national_number: card.number, password: card.temporary_password },
          });
          if (error || (data?.status !== "rotated" && data?.status !== "skipped")) throw error ?? new Error("Could not confirm change");
          if (data.status === "rotated") setDone((current) => [...current, card]);
          else setSkipped((current) => [...current, card.number]);
        } catch {
          setFailed((current) => [...current, card.school]);
        }
      }
      setStatus("انتهت محاولة التبديل.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="space-y-3 border-t pt-3">
    <summary className="cursor-pointer font-semibold">استبدال كلمات المرور المؤقتة</summary>
    <p className="text-sm">كلمة المرور الجديدة فيها حرفان بالإنجليزي و10 أحرف وأرقام عشوائية. التبديل يلغي البطاقة القديمة للحساب الذي تم تحديثه.</p>
    <div className="flex flex-wrap gap-2">
      {!cards.length && <Button variant="outline" type="button" onClick={() => {
        const replacements = directory.filter((school) => school.national_number && school.name !== "صما الثانوية الشاملة للبنين").map(replacementCard);
        setCards(replacements);
        downloadCards(replacements, "school-password-rotation-backup-private", true);
      }}>تجهيز وتنزيل نسخة احتياطية للبطاقات الجديدة</Button>}
      {!!cards.length && <Button variant="outline" type="button" onClick={() =>
        downloadCards(cards, "school-password-rotation-backup-private", true)}>إعادة تنزيل النسخة الاحتياطية</Button>}
      {cards.length > 0 && cards.length > done.length + skipped.length && <Button type="button" disabled={!saved || busy}
        onClick={() => void rotate()}>{failed.length ? "إعادة محاولة الحسابات المتبقية" : "تأكيد تبديل كلمات المرور"}</Button>}
      {done.length > 0 && <Button type="button" variant="outline" onClick={() =>
        downloadCards(done, "school-login-cards-short-private")}>تنزيل البطاقات المفعّلة ({done.length})</Button>}
    </div>
    {cards.length > 0 && cards.length > done.length + skipped.length && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={saved} disabled={busy} onChange={(event) => setSaved(event.target.checked)} />
      حفظت النسخة الاحتياطية على جهازي
    </label>}
    {status && <p role="status">{status} · تم التبديل {done.length} · تم تجاوز {skipped.length}</p>}
    {failed.length > 0 && <details><summary>تعذر تأكيد التبديل لـ{failed.length} مدرسة</summary>
      <ul>{failed.map((school) => <li key={school}>{school}</li>)}</ul>
    </details>}
  </details>;
}
