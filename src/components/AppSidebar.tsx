import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { 
  LayoutDashboard, 
  BookOpen, 
  PlusCircle, 
  Settings, 
  FileText,
  FolderOpen,
  School,
  Users,
  LogOut,
  CircleHelp,
  Code,
  Presentation,
  CalendarDays,
  ClipboardList,
  ChevronDown,
  Wallet,
  Archive,
  Download,
  Loader2,
  BarChart3,
  CloudUpload,
} from "lucide-react";
import { useSchoolIdentity } from "@/hooks/useSchoolIdentity";
import { useAuth } from "@/hooks/useAuth";
import { canOpenSchoolPath } from "@/lib/schoolSections";
import { useFinance } from "@/context/FinanceContext";
import { useNetwork } from "@/context/NetworkContext";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface NavItem {
  path: string;
  label: string;
  icon: React.ElementType;
}

interface NavGroup {
  label: string;
  icon: React.ElementType;
  children: NavItem[];
}

type SidebarEntry = NavItem | NavGroup;

function isGroup(entry: SidebarEntry): entry is NavGroup {
  return "children" in entry;
}

export default function AppSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation();
  const { isAdmin, schoolSections, signOut, backupStatus, lastBackupAt, backupNow } = useAuth();
  const { state: financeState } = useFinance();
  const schoolName = useSchoolIdentity()?.name || financeState.schoolName;
  const { state: networkState } = useNetwork();

  const clientRole = networkState.clientRole;
  const isClient = networkState.mode === "client";

  const financePaths = ["/cashbook", "/transaction", "/summary", "/forms", "/sdi-analysis"];
  const financeActive = financePaths.includes(location.pathname);
  const [financeOpen, setFinanceOpen] = useState(financeActive);

  const isElectron = typeof window !== "undefined" && ((window as any).electronAPI?.runUpdateAction || (window as any).electronAPI?.checkForUpdates);
  const [updateStatus, setUpdateStatus] = useState<string>("idle");
  const [updateVersion, setUpdateVersion] = useState("");
  const [updateProgress, setUpdateProgress] = useState(0);
  const [currentVersion, setCurrentVersion] = useState<string>((window as any).electronAPI?.appVersion || import.meta.env.VITE_APP_VERSION || "3.0.49");

  useEffect(() => {
    if (!isElectron) return;

    void (window as any).electronAPI?.getAppVersion?.().then((version: string) => {
      if (version) setCurrentVersion(version);
    });

    const unsubscribe = (window as any).electronAPI.onUpdateStatus?.((data: { status: string; version?: string; progress?: number }) => {
      setUpdateStatus(data.status);
      if (data.version) setUpdateVersion(data.version);
      if (data.progress !== undefined) setUpdateProgress(data.progress);
    });

    return () => {
      unsubscribe?.();
    };
  }, [isElectron]);

  const hasUpdate = updateStatus === "available" || updateStatus === "downloaded";
  const isUpdating = updateStatus === "checking" || updateStatus === "downloading";

  const handleUpdateClick = () => {
    if (!isElectron) return;
    const api = (window as any).electronAPI;
    if (api?.runUpdateAction) {
      api.runUpdateAction();
      return;
    }
    api?.checkForUpdates?.();
  };
  // Assistant paths: timetable, exams, committees
  const assistantPaths = ["/timetable", "/exams", "/committees", "/student-absence", "/instructions"];
  // Secretary paths: secretary, committees
  const secretaryPaths = ["/secretary", "/committees", "/student-absence", "/instructions"];

  const allEntries: SidebarEntry[] = [
    { path: "/", label: "لوحة التحكم", icon: LayoutDashboard },
    {
      label: "مالية المدرسة",
      icon: Wallet,
      children: [
        { path: "/cashbook", label: "دفتر الصندوق", icon: BookOpen },
        { path: "/transaction", label: "إضافة حركة", icon: PlusCircle },
        { path: "/summary", label: "خلاصة الحسابات", icon: FileText },
        { path: "/forms", label: "المعاملات المالية", icon: FolderOpen },
        { path: "/sdi-analysis", label: "تحليل منحة SDI", icon: BarChart3 },
      ],
    },
    { path: "/timetable", label: "الجدول المدرسي", icon: CalendarDays },
    { path: "/exams", label: "جداول الامتحانات", icon: ClipboardList },
    { path: "/secretary", label: "السكرتير", icon: Archive },
    { path: "/committees", label: "اللجان", icon: Users },
    { path: "/student-absence", label: "غياب الطلبة", icon: ClipboardList },
    { path: "/instructions", label: "التعليمات", icon: CircleHelp },
    { path: "/settings", label: "الإعدادات", icon: Settings },
    ...(isAdmin ? [
      { path: "/users", label: "إدارة المستخدمين", icon: Users },
      { path: "/code-docs", label: "توثيق الكود", icon: Code },
      { path: "/presentation", label: "العرض التقديمي", icon: Presentation },
    ] : []),
  ];

  const accountEntries = isAdmin ? allEntries : allEntries.filter((entry) =>
    isGroup(entry)
      ? entry.children.some((item) => canOpenSchoolPath(item.path, schoolSections))
      : canOpenSchoolPath(entry.path, schoolSections),
  );

  // Filter entries based on client role
  const entries: SidebarEntry[] = isClient && clientRole
    ? accountEntries.filter((entry) => {
        if (isGroup(entry)) return false; // hide finance group for clients
        const allowedPaths = clientRole === "assistant" ? assistantPaths : secretaryPaths;
        return allowedPaths.includes((entry as NavItem).path);
      })
    : accountEntries;

  const renderLink = (item: NavItem) => {
    const isActive = location.pathname === item.path;
    return (
      <Link
        key={item.path}
        to={item.path}
        onClick={onNavigate}
        className={`group flex items-center gap-3 rounded-md border-r-2 px-4 py-2.5 text-sm font-medium transition-colors duration-150 ${
          isActive
            ? "border-sidebar-primary bg-sidebar-accent text-sidebar-foreground"
            : "border-transparent text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
        }`}
      >
        <item.icon className="w-5 h-5" />
        {item.label}
      </Link>
    );
  };

  return (
    <aside className="flex h-screen w-72 flex-col border-l border-sidebar-border bg-sidebar shadow-formal">
      <div className="border-b border-sidebar-border border-t-4 border-t-sidebar-primary p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-sidebar-primary bg-sidebar-foreground">
            <School className="h-6 w-6 text-sidebar" />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight text-sidebar-foreground">الإدارة المدرسية</h1>
            <p className="mt-1 max-w-36 truncate text-xs text-sidebar-foreground/60">{schoolName || "النظام المدرسي المتكامل"}</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {entries.map((entry, idx) => {
          if (isGroup(entry)) {
            return (
              <div key={idx}>
                <Button
                  variant="ghost"
                  onClick={() => setFinanceOpen(!financeOpen)}
                  className={`h-auto w-full justify-start gap-3 rounded-md border-r-2 px-4 py-2.5 text-sm font-medium transition-colors duration-150 ${
                    financeActive
                      ? "border-sidebar-primary bg-sidebar-accent text-sidebar-foreground"
                      : "border-transparent text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                  }`}
                >
                  <entry.icon className="w-5 h-5" />
                  <span className="flex-1 text-right">{entry.label}</span>
                  <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${financeOpen ? "rotate-180" : ""}`} />
                </Button>
                {financeOpen && (
                  <div className="mr-4 mt-1 space-y-1 border-r border-sidebar-border/40 pr-2">
                    {entry.children.map(renderLink)}
                  </div>
                )}
              </div>
            );
          }
          return renderLink(entry);
        })}
      </nav>

      <div className="p-4 border-t border-sidebar-border space-y-2">
        {/* Update Button */}
        {/* Update Button - always visible */}
        <Button
          variant="ghost"
          onClick={handleUpdateClick}
          disabled={isUpdating}
          className={`w-full justify-start gap-3 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 relative ${
            hasUpdate ? "text-primary font-semibold" : ""
          }`}
        >
          {isUpdating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <div className="relative">
              <Download className="w-5 h-5" />
              {hasUpdate && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-destructive rounded-full animate-pulse" />
              )}
            </div>
          )}
          <span className="flex-1 text-right">
            {updateStatus === "checking" ? `جاري التحقق من GitHub Releases...` :
             updateStatus === "available" ? `تحديث متاح ${updateVersion} • الحالي ${currentVersion}` :
             updateStatus === "downloading" ? `تحميل ${updateProgress}% • الجديد ${updateVersion}` :
             updateStatus === "downloaded" ? `جاهز للتثبيت ${updateVersion}` :
             "التحديثات"}
          </span>
        </Button>
        {updateStatus === "downloading" && (
          <Progress value={updateProgress} className="h-1.5 mx-2" />
        )}

        <Button
          variant="ghost"
          onClick={() => void backupNow()}
          disabled={backupStatus === "saving" || backupStatus === "restoring"}
          className="w-full justify-start gap-3 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
        >
          <CloudUpload className="w-5 h-5" />
          <span className="text-xs">
            {backupStatus === "restoring" ? "جارٍ استعادة بياناتك..." :
             backupStatus === "saving" ? "جارٍ الحفظ في السحابة..." :
             backupStatus === "error" ? "تعذّر الحفظ - اضغط للمحاولة" :
             lastBackupAt ? `محفوظ ${lastBackupAt.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}` :
             "حفظ نسخة الآن"}
          </span>
        </Button>

        <Button
          variant="ghost"
          onClick={signOut}
          className="w-full justify-start gap-3 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
        >
          <LogOut className="w-5 h-5" />
          تسجيل الخروج
        </Button>
        <p className="text-sidebar-foreground/40 text-xs text-center">
          {isAdmin ? "مدير النظام" : "مدرسة"} • الإصدار {currentVersion}
        </p>
        <p className="text-sidebar-foreground/40 text-[10px] text-center mt-1">
          © {new Date().getFullYear()} Ali Megdadi. جميع الحقوق محفوظة
        </p>
      </div>
    </aside>
  );
}
