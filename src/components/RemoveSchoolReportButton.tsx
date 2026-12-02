import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export default function RemoveSchoolReportButton({ report, school, schoolName, date, onRemoved }: {
  report: string; school: string; schoolName: string; date: string; onRemoved: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.rpc("remove_school_report", { p_report: report, p_school: school });
      if (result.error) throw result.error;
      setConfirming(false);
      onRemoved();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!confirming) return <Button variant="outline" size="sm" type="button" className="text-destructive"
    onClick={() => setConfirming(true)}>حذف التقرير</Button>;

  return <div className="space-y-2 rounded-lg border border-destructive/30 p-3 text-sm">
    <p>حذف تقرير {schoolName} بتاريخ {date} من قوائم المدرسة والمديرية؟</p>
    <p className="text-muted-foreground">بيانات الجرد الأصلية تبقى في برنامج المدرسة.</p>
    <div className="flex gap-2">
      <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>تأكيد حذف التقرير</Button>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>إلغاء</Button>
    </div>
    {error && <p role="alert">تعذر حذف التقرير. تحقق من الاتصال وصلاحية الحساب.</p>}
  </div>;
}
