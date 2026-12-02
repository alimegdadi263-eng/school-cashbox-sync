import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "OPTIONS, POST",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const denied = () => new Response(JSON.stringify({ error: "Invalid credentials" }), { status: 401, headers });
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return new Response(null, { status: 405, headers });
  try {
    const { number, password } = await request.json();
    if (typeof number !== "string" || !/^[0-9]{6}$/.test(number) ||
      typeof password !== "string" || password.length < 8 || password.length > 128 || password.includes(number)) {
      return denied();
    }
    const url = Deno.env.get("SUPABASE_URL")!;
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
    const { data: account } = await admin.from("school_national_logins").select("user_id")
      .eq("national_number", number).maybeSingle();
    // Send even an unmapped number through Auth so attempts receive the same response and use its rate limits.
    const user = account ? (await admin.auth.admin.getUserById(account.user_id)).data.user : null;
    const login = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
    const { data } = await login.auth.signInWithPassword({ email: user?.email ?? `school-${number}@invalid.example`, password });
    if (!account || data.user?.id !== account.user_id || !data.session) return denied();
    return new Response(JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }), { headers });
  } catch {
    return denied();
  }
});
