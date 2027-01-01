import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Archive, ArrowLeft, Banknote, CalendarDays, ClipboardList, Eye, Files, GraduationCap, Inbox, LockKeyhole, LogOut, MapPin, Network, Newspaper, Package, Trophy, Users } from "lucide-react";
import { type Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import InventoryExchange from "@/components/InventoryExchange";
import AnnualInventoryArchive from "@/components/AnnualInventoryArchive";
import EmployeeCustodyReceipts from "@/components/EmployeeCustodyReceipts";
import EducationDirector from "@/components/EducationDirector";
import DirectorateDocumentSearch, { type DocumentMatch } from "@/components/DirectorateDocumentSearch";
import DirectorateStock from "@/components/DirectorateStock";
import DirectorateStockStatistics from "@/components/DirectorateStockStatistics";
import DirectorateSupplyForms from "@/components/DirectorateSupplyForms";
import DirectorateCircularTemplate from "@/components/DirectorateCircularTemplate";
import DirectorateStaffNames from "@/components/DirectorateStaffNames";
import { directorateStaffRoles, type Duty, type StaffNameRole, type StaffNames } from "@/lib/directorateSupplies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ministryLogo, ministryName, directorateName } from "@/lib/directorateBrand";
import "./index.css";

const directorateDepartments = [
  { name: "قسم اللوازم", Icon: Package },
  { name: "قسم المالية", Icon: Banknote },
  { name: "قسم الشبكات", Icon: Network },
  { name: "قسم التعليم العام", Icon: GraduationCap },
  { name: "قسم الامتحانات", Icon: ClipboardList },
  { name: "قسم شؤون الموظفين", Icon: Users },
  { name: "قسم الإشراف", Icon: Eye },
  { name: "قسم التخطيط", Icon: CalendarDays },
  { name: "قسم الإعلام", Icon: Newspaper },
  { name: "قسم النشاطات", Icon: Trophy },
];

function DirectorateDepartments({ openSupplies }: { openSupplies: () => void }) {
  return <section aria-labelledby="departments-heading" className="space-y-5">
    <h2 id="departments-heading" className="text-2xl font-extrabold text-[#143e30]">أقسام المديرية</h2>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {directorateDepartments.map(({ name, Icon }, index) => <li key={name}>
        {index === 0 ?
          <button type="button" onClick={openSupplies} className="flex min-h-28 w-full items-center gap-4 rounded-xl border border-[#173e31] bg-[#173e31] p-5 text-start text-white transition-colors hover:bg-[#245441] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#173e31]">
            <Icon aria-hidden="true" className="shrink-0 text-[#f0d99a]" />
            <span className="flex-1 text-lg font-bold">{name}</span>
            <ArrowLeft aria-hidden="true" size={20} />
          </button> :
          <div className="flex min-h-28 items-center gap-4 rounded-xl border border-[#cfdfd2] bg-white p-5 text-[#254a3b]">
            <Icon aria-hidden="true" className="shrink-0" />
            <div><h3 className="text-lg font-bold">{name}</h3><p className="mt-1 text-sm text-[#536b60]">تحت الإعداد</p></div>
          </div>}
      </li>)}
    </ul>
  </section>;
}

function DirectorateFormsWorkspace({ directorate }: { directorate: string }) {
  const [view, setView] = useState<"forms" | "circular">("forms");
  return <section className="space-y-5">
    <h2 className="text-2xl font-extrabold text-[#143e30]">موظف النماذج والتعاميم</h2>
    <nav className="flex flex-wrap gap-2" aria-label="أقسام عمل موظف النماذج">
      <Button aria-pressed={view === "forms"} variant={view === "forms" ? "default" : "outline"} onClick={() => setView("forms")}>نماذج اللوازم</Button>
      <Button aria-pressed={view === "circular"} variant={view === "circular" ? "default" : "outline"} onClick={() => setView("circular")}>نموذج التعميم</Button>
    </nav>
    {view === "forms" ? <DirectorateSupplyForms directorate={directorate} downloadOnly /> : <DirectorateCircularTemplate />}
  </section>;
}

function DirectorateWorkspace({ userId, onDirectorName }: { userId: string; onDirectorName: (name: string) => void }) {
  const [duty, setDuty] = useState<Duty | null>();
  const [directorateCode, setDirectorateCode] = useState("");
  const [isEducationDirector, setIsEducationDirector] = useState(false);
  const [suppliesOpen, setSuppliesOpen] = useState(false);
  const [selectedSchool, setSelectedSchool] = useState("");
  const [selectedDocument, setSelectedDocument] = useState<DocumentMatch>();
  const [receiptView, setReceiptView] = useState(false);
  const [individualStatistics, setIndividualStatistics] = useState(false);
  const [view, setView] = useState<"custody" | "supplies" | "schools" | "dashboard" | "forms" | "circular" | "statistics">("custody");
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [formsDirectorate, setFormsDirectorate] = useState("");
  const [staffNames, setStaffNames] = useState<StaffNames>({});
  const [namesStatus, setNamesStatus] = useState<"loading" | "ready" | "error">("loading");
  const [namesRevision, setNamesRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from("directorate_staff").select("duty,is_education_director,directorate_code").eq("user_id", userId).maybeSingle(),
      supabase.from("directorate_forms_staff").select("directorate_code").eq("user_id", userId).maybeSingle(),
    ]).then(([{ data, error }, forms]) => {
        if (!active) return;
        if ([error, forms.error].some((failure) => failure && !["PGRST205", "42P01"].includes(failure.code))) setFailed(true);
        else {
          setFormsDirectorate(forms.data?.directorate_code ?? "");
          setDuty(data?.duty ?? null);
          setDirectorateCode(data?.directorate_code ?? "");
          setIsEducationDirector(!!data?.is_education_director);
          if (data?.is_education_director) setView("dashboard");
        }
      }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, revision]);

  useEffect(() => {
    if (!directorateCode) return;
    let active = true;
    setNamesStatus("loading");
    void Promise.resolve(supabase.from("directorate_staff_names").select("duty,display_name").eq("directorate_code", directorateCode))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setNamesStatus("error");
          return;
        }
        const names: StaffNames = Object.fromEntries(data.map(({ duty, display_name }) => [duty, display_name]));
        setStaffNames(names);
        if (names.director) onDirectorName(names.director);
        setNamesStatus("ready");
      }).catch(() => { if (active) setNamesStatus("error"); });
    return () => { active = false; };
  }, [directorateCode, namesRevision, onDirectorName]);

  function updateStaffName(role: StaffNameRole, name: string) {
    setStaffNames((current) => ({ ...current, [role]: name }));
    if (role === "director") onDirectorName(name);
  }

  if (failed) return <p role="alert">تعذر تحميل صلاحيات قسم اللوازم. <Button variant="outline" onClick={() => {
    setFailed(false);
    setRevision((value) => value + 1);
  }}>إعادة المحاولة</Button></p>;
  if (duty === undefined) return <p role="status">جارٍ تحميل صلاحيات قسم اللوازم…</p>;
  if (formsDirectorate) return <DirectorateFormsWorkspace directorate={formsDirectorate} />;
  if (duty === null) return <InventoryExchange userId={userId} directorate />;
  if (isEducationDirector && !suppliesOpen) return <div className="space-y-5"><DirectorateDepartments openSupplies={() => {
    setView("dashboard");
    setSelectedSchool("");
    setSelectedDocument(undefined);
    setReceiptView(false);
    setSuppliesOpen(true);
  }} />
    {namesStatus === "ready" && <DirectorateStaffNames names={staffNames} onSave={updateStaffName} />}
    {namesStatus === "loading" && <p role="status">جارٍ تحميل أسماء الموظفين…</p>}
    {namesStatus === "error" && <p role="alert">تعذر تحميل أسماء الموظفين. <Button variant="outline" onClick={() => setNamesRevision((value) => value + 1)}>إعادة المحاولة</Button></p>}
  </div>;

  const staffRole = isEducationDirector ? "director" : duty;
  const activeView = duty === "head" ? view : individualStatistics ? "statistics" : duty === "records" ? "schools" : duty;
  const templatesView = activeView === "forms" || activeView === "circular" || activeView === "statistics";
  return <div className="space-y-5">
    {isEducationDirector && <Button type="button" variant="outline" onClick={() => setSuppliesOpen(false)}>العودة إلى أقسام المديرية</Button>}
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#cfdfd2] bg-[#e9f2eb] p-5">
      <div><p className="text-sm font-semibold text-[#395c4a]">{directorateStaffRoles[staffRole].title}</p>
        <h2 className="mt-1 text-2xl font-extrabold text-[#143e30]">{staffNames[staffRole] ?? directorateStaffRoles[staffRole].name}</h2></div>
      {duty === "head" && <nav className="flex flex-wrap gap-2" aria-label="أقسام العمل">
        {isEducationDirector && <Button variant={view === "dashboard" ? "default" : "outline"} onClick={() => setView("dashboard")}>لوحة المتابعة</Button>}
        {([["custody", "أمين العهدة"], ["supplies", "أمين اللوازم"], ["schools", "السجلات وجرد المدارس"], ["statistics", "إحصائية المواد"], ["forms", "نماذج اللوازم"], ["circular", "نموذج التعميم"]] as const).map(([key, label]) =>
          <Button key={key} variant={view === key ? "default" : "outline"} aria-pressed={view === key} onClick={() => { setSelectedDocument(undefined); setView(key); }}>{label}</Button>)}
      </nav>}
      {duty !== "head" && <nav className="flex flex-wrap gap-2" aria-label="أقسام العمل">
        <Button variant={individualStatistics ? "outline" : "default"} aria-pressed={!individualStatistics} onClick={() => setIndividualStatistics(false)}>السجلات</Button>
        <Button variant={individualStatistics ? "default" : "outline"} aria-pressed={individualStatistics} onClick={() => setIndividualStatistics(true)}>إحصائية المواد</Button>
      </nav>}
    </section>
    {duty !== "records" && !templatesView && <DirectorateDocumentSearch openDocument={(match) => {
      setSelectedDocument(match);
      setReceiptView(false);
      if (duty === "head") setView(match.desk === "custody" ? "custody" : "supplies");
    }} />}
    {duty === "head" && activeView !== "dashboard" && !templatesView && <AnnualInventoryArchive directorate />}
    {activeView === "forms" && directorateCode && <DirectorateSupplyForms directorate={directorateCode} />}
    {activeView === "circular" && <DirectorateCircularTemplate />}
    {activeView === "statistics" && <DirectorateStockStatistics duty={duty} />}
    {activeView === "custody" && !receiptView && <DirectorateStockStatistics duty={duty} chartOnly />}
    {activeView === "dashboard" && <EducationDirector openSchool={(code) => { setSelectedSchool(code); setView("schools"); }} />}
    {activeView === "custody" && <nav className="flex gap-2" aria-label="العهدة">
      <Button variant={!receiptView ? "default" : "outline"} aria-pressed={!receiptView} onClick={() => setReceiptView(false)}>سجلات العهدة</Button>
      <Button variant={receiptView ? "default" : "outline"} aria-pressed={receiptView} onClick={() => setReceiptView(true)}>كشوف عهدة الموظفين</Button>
    </nav>}
    {activeView === "custody" && receiptView ? <EmployeeCustodyReceipts /> : activeView === "schools" ? <InventoryExchange userId={userId} directorate staffDuty={duty} initialSchool={selectedSchool} isEducationDirector={isEducationDirector} /> :
      (activeView === "custody" || activeView === "supplies") && <DirectorateStock key={activeView + "/" + (selectedDocument?.id ?? "")} duty={duty} desk={activeView}
        isEducationDirector={isEducationDirector} initialDocument={selectedDocument?.desk === activeView ? selectedDocument : undefined} />}
  </div>;
}

function Directorate() {
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [directorName, setDirectorName] = useState(directorateStaffRoles.director.name);
  const [portalStatus, setPortalStatus] = useState<"checking" | "enabled" | "paused" | "error">("checking");

  useEffect(() => {
    let active = true;
    let checking = false;
    async function checkStatus() {
      if (checking) return;
      checking = true;
      try {
        const { data, error } = await supabase.from("directorate_portal_status").select("enabled").eq("id", 1).single();
        if (active) {
          const notInstalled = error?.code === "PGRST205" || error?.code === "42P01";
          setPortalStatus(notInstalled ? "enabled" : error || !data ? "error" : data.enabled ? "enabled" : "paused");
        }
      } catch {
        if (active) setPortalStatus("error");
      } finally {
        checking = false;
      }
    }
    void checkStatus();
    const timer = window.setInterval(checkStatus, 15_000);
    window.addEventListener("focus", checkStatus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkStatus);
    };
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from("directorate_staff_names").select("display_name")
      .eq("directorate_code", "DIRECTORATE-01").eq("duty", "director").maybeSingle())
      .then(({ data }) => { if (active && data) setDirectorName(data.display_name); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setWorking(true);
    setError("");
    try {
      const result = await supabase.auth.signInWithPassword({
        email: String(data.get("email")).trim(), password: String(data.get("password")),
      });
      if (result.error) setError("تعذر تسجيل الدخول. تحقق من بيانات الحساب والاتصال.");
    } catch {
      setError("تعذر الاتصال بخدمة الدخول.");
    } finally {
      setWorking(false);
    }
  }

  async function signOut() {
    setWorking(true);
    setError("");
    try {
      const result = await supabase.auth.signOut({ scope: "local" });
      if (result.error) setError("تعذر تسجيل الخروج. حاول مرة ثانية.");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة ثانية.");
    } finally {
      setWorking(false);
    }
  }

  return <div className="directorate-shell min-h-screen bg-[#eef3ee] text-[#142b20]" dir="rtl">
    <header className="directorate-masthead border-b-[3px] border-[#c8a149] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <div className="grid h-[70px] w-[70px] shrink-0 place-items-center rounded-full border border-[#e0bd65] bg-white/10 sm:h-20 sm:w-20">
            <img className="h-[58px] w-[58px] rounded-full bg-white object-contain p-1 sm:h-16 sm:w-16" src={ministryLogo} alt="شعار الوزارة" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-white/85 sm:text-sm">{ministryName}</p>
            <h1 className="text-lg font-extrabold leading-tight sm:text-2xl">{directorateName}</h1>
            <p className="text-xs font-medium text-[#f0d99a] sm:text-sm">بوابة المديرية</p>
          </div>
        </div>
        <div className="rounded-xl border border-white/25 bg-white/10 px-4 py-3 sm:ms-auto">
          <p className="text-xs text-[#f0d99a]">مدير التربية والتعليم</p>
          <p className="mt-1 font-bold">{directorName}</p>
        </div>
        {session && <Button variant="secondary" className="gap-2" disabled={working} onClick={() => void signOut()}>
          <LogOut size={16} /> تسجيل الخروج
        </Button>}
      </div>
    </header>
    <section aria-label="موقع المديرية الجغرافي" className="border-b border-[#d8e4db] bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3 lg:px-8">
        <div className="flex items-center gap-3 text-[#173e31]">
          <MapPin size={22} aria-hidden="true" />
          <div>
            <h2 className="font-bold">موقع المديرية الجغرافي</h2>
            <p className="text-sm text-[#496657]">كفريوبا، غرب إشارة ناطفة، مقابل متصرفية لواء غرب إربد</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="rounded-lg border border-[#b5cbbd] px-4 py-2 text-sm font-semibold text-[#173e31] hover:bg-[#e6efe8]" href="https://www.google.com/maps/search/?api=1&query=كفريوبا%20غرب%20إشارة%20ناطفة%20مقابل%20متصرفية%20لواء%20غرب%20إربد" target="_blank" rel="noreferrer">Google Maps</a>
          <a className="rounded-lg bg-[#173e31] px-4 py-2 text-sm font-semibold text-white hover:bg-[#28533e]" href="https://www.waze.com/ul?q=كفريوبا%20غرب%20إشارة%20ناطفة%20متصرفية%20لواء%20غرب%20إربد&navigate=yes" target="_blank" rel="noreferrer">الاتجاهات عبر Waze</a>
        </div>
      </div>
    </section>
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-5 lg:px-8 lg:py-8">
      {portalStatus !== "enabled" ? <p role="status" className="rounded-xl border bg-white p-5">
        {portalStatus === "checking" ? "جارٍ التحقق من حالة البوابة…" : portalStatus === "paused" ?
          "بوابة المديرية متوقفة مؤقتًا بقرار مدير النظام." : "تعذر التحقق من حالة البوابة. ستتم إعادة المحاولة تلقائيًا."}
      </p> : session === undefined ? <p role="status">جارٍ التحميل…</p> : session ?
        <>
          {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
          <DirectorateWorkspace key={session.user.id} userId={session.user.id} onDirectorName={setDirectorName} />
        </> :
        <div className="mx-auto grid max-w-5xl overflow-hidden rounded-2xl border border-[#d8e4db] bg-white sm:grid-cols-[1.1fr_1fr]">
          <section className="border-t-4 border-[#b28a37] bg-[#e6efe8] p-5 sm:p-8 lg:p-10">
            <h2 className="mb-5 text-3xl font-extrabold text-[#173e31]">بوابة قسم اللوازم</h2>
            <ul className="space-y-4 text-sm font-semibold text-[#284e3d]">
              <li className="flex items-center gap-3"><Archive size={19}/> إدارة سجلات اللوازم والعهدة ومتابعة جرد المدارس</li>
              <li className="flex items-center gap-3"><Inbox size={19}/> مراسلة المدارس وطلب تحديث الجرد</li>
              <li className="flex items-center gap-3"><Files size={19}/> الاطلاع على التقارير السابقة وطباعتها</li>
            </ul>
          </section>
          <form className="space-y-4 p-5 sm:p-8 lg:p-10" onSubmit={signIn}>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#173e31]"><LockKeyhole size={18}/> دخول موظف المديرية</h2>
            <label className="block space-y-2"><span className="text-sm font-medium">البريد الإلكتروني</span>
              <Input name="email" type="email" dir="ltr" autoComplete="username" required />
            </label>
            <label className="block space-y-2"><span className="text-sm font-medium">كلمة المرور</span>
              <Input name="password" type="password" dir="ltr" autoComplete="current-password" required />
            </label>
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <Button className="w-full" type="submit" disabled={working}>{working ? "جارٍ الدخول…" : "تسجيل الدخول"}</Button>
          </form>
        </div>}
    </main>
  </div>;
}

createRoot(document.getElementById("root")!).render(<Directorate />);
