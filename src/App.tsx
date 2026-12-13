import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { FinanceProvider } from "@/context/FinanceContext";
import { NetworkProvider, useNetwork } from "@/context/NetworkContext";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { isSchoolAccess, supabase } from "@/integrations/supabase/client";
import Index from "./pages/Index";
import { canOpenSchoolPath } from "@/lib/schoolSections";
import CashBook from "./pages/CashBook";
import TransactionPage from "./pages/TransactionPage";
import MonthlySummary from "./pages/MonthlySummary";
import SettingsPage from "./pages/SettingsPage";
import AdminUsers from "./pages/AdminUsers";
import FinancialForms from "./pages/FinancialForms";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import SubscriptionExpired from "./components/SubscriptionExpired";
import InstructionsPage from "./pages/InstructionsPage";
import CodeDocumentation from "./pages/CodeDocumentation";
import PresentationExport from "./pages/PresentationExport";
import TimetablePage from "./pages/TimetablePage";
import SecretaryPage from "./pages/SecretaryPage";
import SdiAnalysis from "./pages/SdiAnalysis";
import ExamSchedulePage from "./pages/ExamSchedulePage";
import CommitteesPage from "./pages/CommitteesPage";
import StudentAbsencePage from "./pages/StudentAbsencePage";
import AjyalExtension from "./pages/AjyalExtension";
import { TimetableProvider } from "@/context/TimetableContext";
import UpdateNotification from "@/components/UpdateNotification";

const queryClient = new QueryClient();
const isDesktopApp =
  typeof window !== "undefined" &&
  (((window as Window & { electronAPI?: unknown }).electronAPI !== undefined) || window.location.protocol === "file:");
const Router = isDesktopApp ? HashRouter : BrowserRouter;

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: string[] }) {
  const { user, loading, isActive, isAdmin, schoolSections } = useAuth();
  const { pathname } = useLocation();
  const { state: networkState } = useNetwork();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">جاري التحميل...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin && !isActive) return <SubscriptionExpired />;
  if (!isAdmin && !canOpenSchoolPath(pathname, schoolSections)) {
    const destination = networkState.mode === "client" && networkState.clientRole === "assistant" ? "/committees" : "/secretary";
    return <Navigate to={destination} replace />;
  }
  // If connected as LAN client, restrict access based on role
  if (networkState.mode === "client" && networkState.clientRole && allowedRoles) {
    if (!allowedRoles.includes(networkState.clientRole)) {
      return <Navigate to={networkState.clientRole === "secretary" ? "/secretary" : "/committees"} replace />;
    }
  }
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">جاري التحميل...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AuthRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">جاري التحميل...</div>;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function SchoolApplication({ children }: { children: React.ReactNode }) {
  const { user, loading, schoolName, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(false);

  const returnToAdmin = async () => {
    setLeaving(true);
    setLeaveError(false);
    try {
      if (user) await signOut();
      const destination = new URL(window.location.href);
      destination.searchParams.delete("schoolAccess");
      if (isDesktopApp) destination.hash = "/users";
      else destination.pathname = "/users";
      window.location.replace(destination);
    } catch {
      setLeaveError(true);
      setLeaving(false);
    }
  };

  if (isSchoolAccess) return (
    <>
      <div dir="rtl" className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-primary px-4 py-2 text-primary-foreground">
        <span>{loading ? "جارٍ فتح حساب المدرسة…" : user ? `جلسة مدير النظام في حساب المدرسة · ${schoolName}` : "انتهت جلسة المدرسة"}</span>
        <button type="button" className="rounded border px-3 py-1" disabled={leaving || loading} onClick={() => void returnToAdmin()}>
          {leaving ? "جارٍ الرجوع…" : "الرجوع إلى إدارة الحسابات"}
        </button>
        {leaveError && <span role="alert">تعذر إنهاء جلسة المدرسة. حاول مرة أخرى.</span>}
      </div>
      {user && children}
    </>
  );

  if (user?.app_metadata.inventory_directorate === true) return (
    <main dir="rtl" className="mx-auto max-w-lg space-y-4 p-6 text-right">
      <h1 className="text-xl font-bold">جرد المدارس</h1>
      <p>استخدم بوابة المديرية للدخول بهذا الحساب.</p>
      <a className="underline" href="./directorate.html">فتح بوابة المديرية</a>
      <button className="block underline" onClick={() => void supabase.auth.signOut({ scope: "local" })}>تسجيل الخروج</button>
    </main>
  );
  return <>{children}</>;
}

function TimetableForCurrentAccount({ children }: { children: React.ReactNode }) {
  const { user, backupStatus } = useAuth();
  if (user && backupStatus === "restoring") {
    return <div className="min-h-screen grid place-items-center text-muted-foreground">جارٍ استعادة بيانات الحساب…</div>;
  }
  return <TimetableProvider accountId={user?.id}>{children}</TimetableProvider>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <SchoolApplication>
        <NetworkProvider>
        <FinanceProvider>
          <TimetableForCurrentAccount>
          <Toaster />
          <Sonner />
          <UpdateNotification />
          <Router>
            <Routes>
              <Route path="/login" element={<AuthRoute><Auth /></AuthRoute>} />
              <Route path="/" element={<ProtectedRoute allowedRoles={["assistant", "secretary"]}><Index /></ProtectedRoute>} />
              <Route path="/cashbook" element={<ProtectedRoute><CashBook /></ProtectedRoute>} />
              <Route path="/transaction" element={<ProtectedRoute><TransactionPage /></ProtectedRoute>} />
              <Route path="/summary" element={<ProtectedRoute><MonthlySummary /></ProtectedRoute>} />
              <Route path="/forms" element={<ProtectedRoute><FinancialForms /></ProtectedRoute>} />
              <Route path="/instructions" element={<ProtectedRoute><InstructionsPage /></ProtectedRoute>} />
              <Route path="/timetable" element={<ProtectedRoute allowedRoles={["assistant"]}><TimetablePage /></ProtectedRoute>} />
              <Route path="/exams" element={<ProtectedRoute allowedRoles={["assistant"]}><ExamSchedulePage /></ProtectedRoute>} />
              <Route path="/secretary" element={<ProtectedRoute allowedRoles={["secretary"]}><SecretaryPage /></ProtectedRoute>} />
              <Route path="/sdi-analysis" element={<ProtectedRoute><SdiAnalysis /></ProtectedRoute>} />
              <Route path="/committees" element={<ProtectedRoute allowedRoles={["assistant", "secretary"]}><CommitteesPage /></ProtectedRoute>} />
              <Route path="/student-absence" element={<ProtectedRoute><StudentAbsencePage /></ProtectedRoute>} />
              <Route path="/ajyal-extension" element={<ProtectedRoute><AjyalExtension /></ProtectedRoute>} />
              <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
              <Route path="/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
              <Route path="/code-docs" element={<AdminRoute><CodeDocumentation /></AdminRoute>} />
              <Route path="/presentation" element={<AdminRoute><PresentationExport /></AdminRoute>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Router>
          </TimetableForCurrentAccount>
        </FinanceProvider>
        </NetworkProvider>
        </SchoolApplication>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
