import { useEffect, useState, type FormEvent } from "react";
import SchoolBatchProvisioning from "@/components/SchoolBatchProvisioning";
import { staffDuties } from "@/lib/directorateSupplies";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";
import DirectorateStaffAdmin from "@/components/DirectorateStaffAdmin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

type Account = { id: string; email: string; name: string | null; school: boolean };
type Registry = {
  schools: { code: string; name: string; directorate_code: string }[];
  members: { user_id: string; school_code: string | null; directorate_code: string | null }[];
  accounts: Account[];
  national_logins?: { user_id: string; national_number: string }[];
  staff?: { user_id: string; duty: string }[];
};

const directorate = "DIRECTORATE-01";
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3";

export default function InventoryAdmin() {
  const [accountSearch, setAccountSearch] = useState("");
  const [directory, setDirectory] = useState<{ name: string; national_number: string | null }[]>([]);
  const [nationalNumber, setNationalNumber] = useState("");
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [portalAccount, setPortalAccount] = useState("");
  const [schoolAccount, setSchoolAccount] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, error } = await supabase.rpc("list_inventory_admin");
    if (error) throw error;
    const next = data as Registry;
    setRegistry(next);
    setPortalAccount(next.members.find((member) => member.directorate_code === directorate)?.user_id ?? "");
  }

  useEffect(() => {
    void supabase.from("directorate_school_directory").select("name,national_number").eq("directorate_code", directorate)
      .order("list_order").then(({ data }) => setDirectory(data ?? []));
    void load().catch(() => setNotice("تعذر تحميل إدارة الربط. تأكد من تطبيق تحديث قاعدة البيانات."));
  }, []);

  async function save(
    action: string, code: string, account?: string, name?: string,
  ) {
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("save_inventory_admin", {
        action, code, ...(account ? { account_id: account } : {}),
        ...(name ? { school_name: name, directorate } : {}),
      });
      if (error) {
        setNotice(error.code === "23505" ? "هذا الحساب أو الرمز مرتبط بمدرسة أو مديرية أخرى." : "تعذر حفظ الربط. تحقق من الحساب والرمز.");
        return;
      }
      try {
        await load();
        setNotice("تم حفظ الربط.");
      } catch {
        setNotice("تم حفظ الربط. حدّث الصفحة لتحميل القائمة الجديدة.");
      }
    } catch {
      setNotice("تعذر الاتصال بخدمة الربط.");
    } finally {
      setBusy(false);
    }
  }

  function linkSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (schoolAccount && schoolName.trim()) void save("school", schoolCode.trim().toUpperCase(), schoolAccount, schoolName);
  }

  async function linkNationalNumber() {
    if (busy || !schoolAccount || !nationalNumber) return;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("link_school_national_login", { p_number: nationalNumber, p_user: schoolAccount });
      if (error) throw error;
      await load();
      setNationalNumber("");
      setNotice("تم ربط حساب المدرسة بالمديرية وبالرقم الوطني. تستخدم المدرسة كلمة مرورها الخاصة.");
    } catch {
      setNotice("تعذر الربط. تأكد من اختيار حساب المدرسة الصحيح وأن الرقم غير مربوط بحساب آخر.");
    } finally {
      setBusy(false);
    }
  }

  if (!registry) return <p role="status">{notice || "جارٍ تحميل إعدادات الربط…"}</p>;

  const schools = registry.schools.filter((school) => school.directorate_code === directorate);
  const staff = new Map(registry.staff?.map(({ user_id, duty }) => [user_id, duty]));
  const nationalLogins = new Map(registry.national_logins?.map(({ user_id, national_number }) => [user_id, national_number]));
  const memberships = new Map(registry.members.map((entry) => [entry.user_id, entry]));
  const schoolNames = new Map(registry.schools.map(({ code, name }) => [code, name]));
  const accounts = registry.accounts.map((account) => {
    const duty = staff.get(account.id);
    const member = memberships.get(account.id);
    const title = duty === "director" ? "مدير التربية والتعليم" : duty ? staffDuties[duty]?.title ?? duty :
      account.school ? "حساب مدرسة" : member?.directorate_code ? "حساب بوابة المديرية" : "حساب غير مربوط";
    return { ...account, title, login: nationalLogins.get(account.id) ?? account.email,
      name: schoolNames.get(member?.school_code ?? "") ?? account.name ?? "" };
  }).filter((account) => [account.login, account.email, account.title, account.name].join(" ").toLowerCase()
    .includes(accountSearch.trim().toLowerCase()));
  const activePortal = registry.members.find((member) => member.directorate_code === directorate);
  return <section dir="rtl" className="space-y-4 rounded-lg border bg-card p-4">
    <h2 className="text-lg font-semibold">إدارة ربط المديرية والمدارس</h2>
    <section className="space-y-3 rounded-md border p-3">
      <h3 className="font-semibold">دليل حسابات المدارس والمديرية</h3>
      <label className="block max-w-md text-sm">بحث عن حساب<Input value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} /></label>
      <div className="max-h-96 overflow-auto"><table className="stock-register-table w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr><th>المدرسة</th><th>الصلاحية</th><th>اسم الدخول</th><th>البريد</th><th>الإجراءات</th></tr></thead>
        <tbody>{accounts.map((account) => <tr key={account.id}><td>{account.name || "—"}</td><td>{account.title}</td>
          <td><bdi>{account.login}</bdi></td><td><bdi>{account.email}</bdi></td>
          <td><ChangePasswordDialog targetUserId={account.id} targetName={account.name ? account.name + " (" + account.login + ")" : account.login} /></td></tr>)}</tbody>
      </table></div>
      {!accounts.length && <p className="text-sm">لا توجد حسابات مطابقة.</p>}
    </section>
    <div className="grid gap-4 md:grid-cols-2">
      <section className="space-y-3 rounded-md border p-3">
        <h3 className="font-semibold">حساب بوابة المديرية</h3>
        <p className="text-sm text-muted-foreground">{activePortal ? "وصول المديرية مفعّل." : "وصول المديرية موقوف."}</p>
        <label className="block space-y-1"><span>حساب الدخول</span>
          <select className={selectClass} value={portalAccount} disabled={busy} onChange={(event) => setPortalAccount(event.target.value)}>
            <option value="">اختر حسابًا مخصصًا للمديرية</option>
            {registry.accounts.filter((account) => !account.school).map((account) =>
              <option key={account.id} value={account.id}>{account.email}</option>,
            )}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !portalAccount || portalAccount === activePortal?.user_id}
            onClick={() => void save("directorate", directorate, portalAccount)}>تفعيل الحساب المحدد</Button>
          {activePortal && <Button variant="outline" disabled={busy} onClick={() => void save("disable_directorate", directorate)}>إيقاف الوصول</Button>}
        </div>
      </section>
      <form className="space-y-3 rounded-md border p-3" onSubmit={linkSchool}>
        <h3 className="font-semibold">ربط حساب مدرسة</h3>
        <label className="block space-y-1"><span>حساب المدرسة</span>
          <select required className={selectClass} value={schoolAccount} disabled={busy} onChange={(event) => {
            const id = event.target.value;
            const code = registry.members.find((member) => member.user_id === id)?.school_code ?? "";
            const school = schools.find((entry) => entry.code === code);
            setSchoolAccount(id);
            setNationalNumber("");
            setSchoolCode(code);
            setSchoolName(school?.name ?? registry.accounts.find((account) => account.id === id)?.name ?? "");
          }}>
            <option value="">اختر مدرسة</option>
            {registry.accounts.filter((account) => account.school).map((account) =>
              <option key={account.id} value={account.id}>{account.name ? account.name + " — " : ""}{account.email}</option>,
            )}
          </select>
        </label>
        <label className="block space-y-1"><span>اسم المدرسة</span>
          <Input list="directorate-school-names" value={schoolName} disabled={busy} onChange={(event) => setSchoolName(event.target.value)} maxLength={150} required />
        </label>
        <datalist id="directorate-school-names">{directory.map(({ name }) => <option value={name} key={name} />)}</datalist>
        <label className="block space-y-1"><span>رمز المدرسة بالأحرف الإنجليزية والأرقام</span>
          <Input value={schoolCode} disabled={busy} dir="ltr" placeholder="SCHOOL-02" pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,39}" maxLength={40}
            onChange={(event) => setSchoolCode(event.target.value.toUpperCase())} required />
        </label>
        <Button type="submit" disabled={busy}>حفظ ربط المدرسة</Button>
        <label className="block space-y-1"><span>الرقم الوطني من دليل المدارس</span>
          <select className={selectClass} value={nationalNumber} disabled={busy} onChange={(event) => setNationalNumber(event.target.value)}>
            <option value="">اختر المدرسة من الدليل</option>
            {directory.filter(({ national_number }) => national_number).map(({ name, national_number }) =>
              <option key={national_number} value={national_number!}>{name} — {national_number}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" disabled={busy || !schoolAccount || !nationalNumber}
          onClick={() => void linkNationalNumber()}>ربط الحساب بالرقم الوطني</Button>
      </form>
    </div>
    <SchoolBatchProvisioning directory={directory} />
    <DirectorateStaffAdmin code={directorate} accounts={registry.accounts.filter((account) =>
      !account.school && !registry.members.some((member) => member.user_id === account.id))}
      legacyDirectors={registry.accounts.filter((account) => !account.school && registry.members.some((member) =>
        member.user_id === account.id && member.directorate_code === directorate))} />
    <h3 className="font-semibold">المدارس الظاهرة للمديرية</h3>
    {schools.length ? <ul className="divide-y rounded-md border">
      {schools.map((school) => {
        const members = registry.members.filter((member) => member.school_code === school.code);
        return <li key={school.code} className="space-y-2 p-3">
          <p>{school.name} <span className="text-sm text-muted-foreground" dir="ltr">({school.code})</span></p>
          {members.length ? members.map((member) => <div key={member.user_id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">{registry.accounts.find((account) => account.id === member.user_id)?.email ?? member.user_id}</span>
            <Button size="sm" variant="outline" disabled={busy}
              onClick={() => void save("unlink_school", school.code, member.user_id)}>إيقاف إرسال هذا الحساب</Button>
          </div>) : <p className="text-sm text-muted-foreground">ما في حساب إرسال مفعّل لهذه المدرسة.</p>}
        </li>;
      })}
    </ul> : <p className="text-sm text-muted-foreground">لسه ما في مدارس مسجّلة.</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
