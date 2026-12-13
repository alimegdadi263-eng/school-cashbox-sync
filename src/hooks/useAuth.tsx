import { useState, useEffect, createContext, useContext, ReactNode } from "react";
import { isSchoolAccess, supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { useSessionPresence, clearSessionPresence } from "./useSessionPresence";
import { useCloudBackup, type CloudBackupStatus } from "./useCloudBackup";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isAdmin: boolean;
  isActive: boolean;
  subscriptionExpiresAt: string | null;
  userRole: string | null;
  schoolSections: string[];
  schoolName: string;
  backupStatus: CloudBackupStatus;
  lastBackupAt: Date | null;
  backupNow: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [subscriptionExpiresAt, setSubscriptionExpiresAt] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState("");

  const [sectionAccess, setSectionAccess] = useState<{ userId: string; sections: string[] } | null>(null);
  const schoolSections = sectionAccess && sectionAccess.userId === user?.id ? sectionAccess.sections : [];

  useEffect(() => {
    let isMounted = true;

    const resetUserState = () => {
      if (!isMounted) return;
      setSectionAccess(null);
      setUserRole(null);
      setIsAdmin(false);
      setIsActive(true);
      setSubscriptionExpiresAt(null);
      setSchoolName("");
    };

    const loadUserData = async (userId: string) => {
      try {
        const [roleRes, profileRes, sectionsRes] = await Promise.all([
          supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase
            .from("profiles")
            .select("school_name, is_active, subscription_expires_at")
            .eq("id", userId)
            .maybeSingle(),
          supabase.from("school_section_access").select("sections").eq("user_id", userId).maybeSingle(),
        ]);

        if (!isMounted) return;

        const role = roleRes.data?.role || null;
        setSectionAccess({ userId, sections: sectionsRes.data?.sections ?? [] });
        setUserRole(role);
        setIsAdmin(role === "admin");
        setIsActive(role === "admin" ? true : (profileRes.data?.is_active ?? true));
        setSubscriptionExpiresAt(profileRes.data?.subscription_expires_at || null);
        setSchoolName(profileRes.data?.school_name || "");
      } catch (error) {
        console.error("Error fetching user data:", error);
        resetUserState();
      }
    };

    const handleSession = async (nextSession: Session | null) => {
      if (!isMounted) return;

      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user) {
        await loadUserData(nextSession.user.id);
      } else {
        resetUserState();
      }

      if (isMounted) setLoading(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void handleSession(nextSession);
    });

    const init = async () => {
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        await handleSession(initialSession);
      } catch (error) {
        console.error("Error initializing auth:", error);
        resetUserState();
        if (isMounted) setLoading(false);
      }
    };

    void init();

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // نبضة الجلسة: تسجيل هذا الجهاز كجلسة نشطة للحساب الحالي
  const schoolUserId = user?.app_metadata.inventory_directorate === true ? null : user?.id ?? null;
  useSessionPresence(isSchoolAccess ? null : schoolUserId);

  // النسخ الاحتياطي السحابي: استعادة العمل عند الدخول وحفظه تلقائياً أثناء العمل
  const { status: backupStatus, lastSyncedAt: lastBackupAt, backupNow } = useCloudBackup(schoolUserId);

  const signOut = async () => {
    // حفظ آخر نسخة قبل الخروج حتى لا يضيع أي عمل
    try {
      await backupNow();
    } catch (e) {
      console.error("backup before signOut failed", e);
    }
    if (isSchoolAccess) {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      return;
    }
    if (user?.id) await clearSessionPresence(user.id);
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, isAdmin, isActive, subscriptionExpiresAt, userRole, schoolSections, schoolName, backupStatus, lastBackupAt, backupNow, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
