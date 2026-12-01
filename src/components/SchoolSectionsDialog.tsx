import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { optionalSchoolSections } from "@/lib/schoolSections";

export default function SchoolSectionsDialog({ userId, schoolName }: { userId: string; schoolName: string }) {
  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setNotice("");
    setReady(false);
    void (async () => {
      try {
        const { data, error } = await supabase.from("school_section_access").select("sections").eq("user_id", userId).maybeSingle();
        if (error) throw error;
        if (!active) return;
        setSections(data?.sections ?? []);
        setReady(true);
      } catch {
        if (active) setNotice("تعذر تحميل الصلاحيات. تحقق من إعداد الخدمة وحاول مرة ثانية.");
      }
    })();
    return () => { active = false; };
  }, [open, userId, attempt]);

  async function save() {
    setSaving(true);
    setNotice("");
    try {
      const { error } = await supabase.from("school_section_access").upsert({ user_id: userId, sections });
      if (error) throw error;
      setNotice("تم حفظ الصلاحيات. تظهر للمدرسة بعد إعادة تحميل البرنامج.");
    } catch {
      setNotice("تعذر حفظ الصلاحيات. حاول مرة ثانية.");
    } finally {
      setSaving(false);
    }
  }

  return <Dialog open={open} onOpenChange={(value) => { if (!saving) setOpen(value); }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">صلاحيات الأقسام</Button></DialogTrigger>
    <DialogContent dir="rtl" className="text-right">
      <DialogHeader>
        <DialogTitle>صلاحيات {schoolName}</DialogTitle>
        <DialogDescription>السكرتير واللجان وغياب الطلبة والتعليمات متاحة لكل مدرسة.</DialogDescription>
      </DialogHeader>
      {ready ? <>
        {optionalSchoolSections.map((section) => <label key={section.id} className="flex items-center gap-2">
          <input type="checkbox" disabled={saving} checked={sections.includes(section.id)} onChange={(event) => {
            setNotice("");
            setSections(event.target.checked ? [...sections, section.id] : sections.filter((id) => id !== section.id));
          }} />
          {section.label}
        </label>)}
        <Button disabled={saving} onClick={() => void save()}>{saving ? "جارٍ الحفظ…" : "حفظ الصلاحيات"}</Button>
      </> : notice ? <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>إعادة المحاولة</Button> : <p>جارٍ تحميل الصلاحيات…</p>}
      {notice && <p role="status">{notice}</p>}
    </DialogContent>
  </Dialog>;
}
