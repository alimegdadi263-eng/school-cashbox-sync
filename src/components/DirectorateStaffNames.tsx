import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { directorateStaffRoles, type StaffNameRole, type StaffNames } from "@/lib/directorateSupplies";

const roles = Object.keys(directorateStaffRoles) as StaffNameRole[];

export default function DirectorateStaffNames({ names, onSave }: {
  names: StaffNames;
  onSave: (role: StaffNameRole, name: string) => void;
}) {
  const [draft, setDraft] = useState<StaffNames>({});
  const [saving, setSaving] = useState<StaffNameRole>();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>, role: StaffNameRole, name: string) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(role);
    setMessage("");
    setFailed(false);
    try {
      const { data, error } = await supabase.rpc("set_directorate_staff_name", { p_duty: role, p_name: name });
      if (error || !data) throw error ?? new Error("Missing saved name");
      onSave(role, data);
      setDraft((current) => ({ ...current, [role]: undefined }));
      setMessage(`تم حفظ اسم ${directorateStaffRoles[role].title}.`);
    } catch {
      setFailed(true);
      setMessage("تعذر حفظ الاسم. حاول مرة أخرى.");
    } finally {
      setSaving(undefined);
    }
  }

  return <details className="rounded-xl border border-[#cfdfd2] bg-white p-5">
    <summary className="cursor-pointer font-bold text-[#143e30]">تعديل أسماء موظفي المديرية</summary>
    <p className="mt-3 text-sm text-muted-foreground">هذه الأسماء تظهر في البوابة. تُدار حسابات الدخول والصلاحيات من إدارة الحسابات.</p>
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {roles.map((role) => {
        const savedName = names[role] ?? directorateStaffRoles[role].name;
        const value = draft[role] ?? savedName;
        return <form key={role} className="flex items-end gap-2" onSubmit={(event) => void save(event, role, value)}>
          <label className="min-w-0 flex-1 space-y-1">
            <span className="text-sm font-medium">{directorateStaffRoles[role].title}</span>
            <Input value={value} maxLength={120} required disabled={saving === role} onChange={(event) => {
              const name = event.target.value;
              setDraft((current) => ({ ...current, [role]: name }));
            }} />
          </label>
          <Button type="submit" disabled={!!saving || !value.trim() || value.trim() === savedName}>
            {saving === role ? "جارٍ الحفظ…" : "حفظ الاسم"}
          </Button>
        </form>;
      })}
    </div>
    {message && <p role={failed ? "alert" : "status"} className="mt-3 text-sm">{message}</p>}
  </details>;
}
