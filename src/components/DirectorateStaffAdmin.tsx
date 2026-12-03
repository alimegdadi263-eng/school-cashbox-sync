import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { staffDuties, type Duty } from "@/lib/directorateSupplies";

const roles = { director: { title: "مدير التربية والتعليم", name: "الدكتور زياد الجراح" }, ...staffDuties };
const duties = Object.keys(roles) as (Duty | "director")[];
type Assignment = (typeof duties)[number];
type Staff = { user_id: string; duty: Assignment };

export default function DirectorateStaffAdmin({ code, accounts, legacyDirectors = [] }: { code: string; accounts: { id: string; email: string }[]; legacyDirectors?: { id: string; email: string }[] }) {
  const [assigned, setAssigned] = useState<Staff[]>();
  const [chosen, setChosen] = useState<Partial<Record<Assignment, string>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.rpc("list_directorate_staff", { p_code: code })).then(({ data, error }) => {
      if (!active) return;
      if (error) setNotice("تعذر تحميل وظائف قسم اللوازم. تحقق من تحديث قاعدة البيانات.");
      else setAssigned(data);
    }).catch(() => { if (active) setNotice("تعذر الاتصال بخدمة حسابات قسم اللوازم."); });
    return () => { active = false; };
  }, [code]);

  async function save(event: FormEvent<HTMLFormElement>, duty: Assignment) {
    event.preventDefault();
    if (busy || !assigned || chosen[duty] === undefined) return;
    const user = chosen[duty];
    setBusy(true);
    setNotice("");
    try {
      const { error } = duty === "director"
        ? await supabase.rpc("assign_education_director", { p_code: code, p_user: user || null })
        : await supabase.rpc("manage_directorate_staff", {
        p_code: code, p_duty: duty, ...(user ? { p_user: user } : {}),
      });
      if (error) throw error;
      setAssigned([...assigned.filter((entry) => entry.duty !== duty), ...(user ? [{ duty, user_id: user }] : [])]);
      setChosen((current) => ({ ...current, [duty]: undefined }));
      setNotice(user ? "تم ربط الحساب بالوظيفة." : "تم إيقاف صلاحية الوظيفة.");
    } catch {
      setNotice("تعذر حفظ الربط. اختر حسابًا مخصصًا لهذه الوظيفة وغير مرتبط بدور آخر.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-3 rounded-md border p-4">
    <h3 className="font-semibold">حسابات قسم اللوازم</h3>
    <p className="text-sm text-muted-foreground">أنشئ حسابات الدخول المخصصة ثم اربط كل حساب بوظيفته هنا.</p>
    {assigned && <div className="grid gap-3 md:grid-cols-2">
      {duties.map((duty) => {
        const current = assigned.find((entry) => entry.duty === duty)?.user_id ?? "";
        const value = chosen[duty] ?? current;
        return <form key={duty} onSubmit={(event) => void save(event, duty)} className="space-y-2 rounded-lg border p-3">
          <label className="block space-y-2"><span>{roles[duty].title} — {roles[duty].name}</span>
            <select className="h-10 w-full rounded-md border border-input bg-background px-3" value={value} disabled={busy}
              onChange={(event) => setChosen((state) => ({ ...state, [duty]: event.target.value }))}>
              <option value="">بدون حساب مفعّل</option>
              {(duty === "director" ? [...accounts, ...legacyDirectors] : accounts).filter((account) => !assigned.some((entry) => entry.duty !== duty && entry.user_id === account.id))
                .map((account) => <option key={account.id} value={account.id}>{account.email}</option>)}
            </select>
          </label>
          <Button size="sm" disabled={busy || value === current}>{value ? "حفظ الربط" : "إيقاف صلاحية الوظيفة"}</Button>
        </form>;
      })}
    </div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
