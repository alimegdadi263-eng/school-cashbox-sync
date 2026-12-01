import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { type Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import InventoryExchange from "@/components/InventoryExchange";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ministryLogo, ministryName, directorateName } from "@/lib/directorateBrand";
import "./index.css";

function Directorate() {
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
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

  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="border-b-4 border-[#b99a4b] bg-[#143b2d] text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5">
        <div className="flex items-center gap-4">
          <img className="h-16 w-16 shrink-0 rounded-full bg-white object-contain p-1" src={ministryLogo} alt="شعار الوزارة" />
          <div>
            <p className="text-sm text-white/90">{ministryName}</p>
            <h1 className="text-lg font-bold sm:text-2xl">{directorateName}</h1>
            <p className="text-sm text-[#eddeac]">بوابة جرد المدارس والمراسلات</p>
          </div>
        </div>
        {session && <Button variant="secondary" disabled={working} onClick={() => void signOut()}>تسجيل الخروج</Button>}
      </div>
    </header>
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      {session === undefined ? <p role="status">جارٍ التحميل…</p> : session ?
        <InventoryExchange key={session.user.id} userId={session.user.id} directorate /> :
        <form className="mx-auto max-w-md space-y-4 rounded-lg border bg-card p-6" onSubmit={signIn}>
          <h2 className="text-xl font-semibold">دخول موظف المديرية</h2>
          <label className="block space-y-2"><span>البريد الإلكتروني</span>
            <Input name="email" type="email" dir="ltr" autoComplete="username" required />
          </label>
          <label className="block space-y-2"><span>كلمة المرور</span>
            <Input name="password" type="password" dir="ltr" autoComplete="current-password" required />
          </label>
          <Button type="submit" disabled={working}>{working ? "جارٍ الدخول…" : "تسجيل الدخول"}</Button>
        </form>}
      {error && <p role="alert">{error}</p>}
    </main>
  </div>;
}

createRoot(document.getElementById("root")!).render(<Directorate />);
