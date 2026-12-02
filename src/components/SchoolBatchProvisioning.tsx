import { useState } from "react";
import { saveAs } from "file-saver";
import PizZip from "pizzip";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type School = { name: string; national_number: string | null };
type Created = { status: "created"; school: string; number: string; temporary_password: string };
type Response = Created | { status: "already_linked" };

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
    {failed.length > 0 && <details><summary>تعذر تجهيز {failed.length} مدرسة</summary>
      <ul>{failed.map((name) => <li key={name}>{name}</li>)}</ul>
    </details>}
  </section>;
}
