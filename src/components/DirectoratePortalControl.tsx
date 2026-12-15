import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export default function DirectoratePortalControl() {
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");

  async function load() {
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase.from("directorate_portal_status").select("enabled").eq("id", 1).single();
      if (error || !data) throw error;
      setEnabled(data.enabled);
    } catch {
      setNotice("تعذر تحميل حالة بوابة المديرية.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function toggle() {
    if (enabled === undefined || busy) return;
    if (enabled && !window.confirm("هل تريد إيقاف بوابة المديرية لجميع المستخدمين؟")) return;
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase.from("directorate_portal_status").update({ enabled: !enabled })
        .eq("id", 1).eq("enabled", enabled).select("enabled").single();
      if (error || !data) throw error;
      setEnabled(data.enabled);
      setNotice(data.enabled ? "تم تشغيل بوابة المديرية." : "تم إيقاف بوابة المديرية.");
    } catch {
      await load();
      setNotice("تعذر تغيير الحالة. راجع الحالة الحالية وحاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
    <div>
      <h2 className="font-semibold">حالة بوابة المديرية</h2>
      <p className="text-sm text-muted-foreground">{enabled === undefined ? "الحالة غير متاحة" : enabled ? "تعمل" : "متوقفة مؤقتًا"}</p>
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </div>
    {enabled === undefined ?
      <Button variant="outline" disabled={busy} onClick={() => void load()}>تحديث الحالة</Button> :
      <Button variant={enabled ? "destructive" : "default"} disabled={busy} onClick={() => void toggle()}>
        {enabled ? "إيقاف بوابة المديرية" : "تشغيل بوابة المديرية"}
      </Button>}
  </section>;
}
