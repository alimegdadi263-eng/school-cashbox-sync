import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405, { error: "طريقة الطلب غير مدعومة" });

  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return reply(401, { error: "يرجى تسجيل الدخول" });

    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = { persistSession: false, autoRefreshToken: false };
    const login = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth });
    const { data: caller, error: callerError } = await login.auth.getUser(token);
    if (callerError || !caller.user) return reply(401, { error: "يرجى تسجيل الدخول" });

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth });
    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", caller.user.id).maybeSingle();
    if (role?.role !== "admin" || caller.user.app_metadata.inventory_directorate === true) {
      return reply(403, { error: "صلاحية مدير النظام مطلوبة" });
    }
    if (caller.user.factors?.some((factor) => factor.status === "verified")) {
      const { data: assurance } = await login.auth.mfa.getAuthenticatorAssuranceLevel(token);
      if (assurance?.currentLevel !== "aal2") return reply(403, { error: "أكمل التحقق الثنائي أولًا" });
    }

    const { userId } = await req.json();
    if (typeof userId !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) {
      return reply(400, { error: "معرف المدرسة غير صالح" });
    }

    const [targetRole, profile, target] = await Promise.all([
      admin.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
      admin.from("profiles").select("is_active").eq("id", userId).maybeSingle(),
      admin.auth.admin.getUserById(userId),
    ]);
    const school = target.data?.user;
    if (targetRole.data?.role !== "school" || !profile.data?.is_active ||
      !school?.email || !school.email_confirmed_at || school.app_metadata.inventory_directorate === true ||
      school.factors?.some((factor) => factor.status === "verified")) {
      return reply(403, { error: "يتطلب الدخول حساب مدرسة مفعّل ومؤكد ومتاح للدخول المباشر" });
    }

    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: school.email });
    if (linkError || link.user.id !== userId) return reply(502, { error: "تعذر تجهيز جلسة المدرسة" });

    const { error: auditError } = await admin.from("admin_school_access_log").insert({
      administrator_id: caller.user.id,
      school_user_id: userId,
    });
    if (auditError) return reply(500, { error: "تعذر حفظ سجل الدخول" });

    const { data, error } = await login.auth.verifyOtp({ type: "email", token_hash: link.properties.hashed_token });
    if (error || data.user?.id !== userId || !data.session) return reply(502, { error: "تعذر فتح جلسة المدرسة" });
    return reply(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch {
    return reply(500, { error: "تعذر فتح حساب المدرسة" });
  }
});
