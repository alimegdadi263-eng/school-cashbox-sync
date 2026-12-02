import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SCHOOL_DIRECTORATE = "DIRECTORATE-01";
const headers = {
  "Content-Type": "application/json", "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const options = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const client = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
  const token = request.headers.get("Authorization")?.replace(/^Bearer /i, "");
  if (!token) return reply({ error: "Admin required" }, 403);
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return reply({ error: "Admin required" }, 403);
  const { data: role, error: roleError } = await client.from("user_roles").select("role")
    .eq("user_id", user.id).eq("role", "admin").maybeSingle();
  if (!role || roleError) return reply({ error: "Admin required" }, 403);

  let body: { national_number?: string; action?: string; password?: string };
  try { body = await request.json(); } catch { return reply({ error: "Invalid request" }, 400); }
  const number = body?.national_number;
  if (typeof number !== "string" || !/^[0-9]{6}$/.test(number)) return reply({ error: "Invalid school number" }, 400);

  const { data: roster, error: rosterError } = await client.from("directorate_school_directory")
    .select("name").eq("directorate_code", SCHOOL_DIRECTORATE).eq("national_number", number).maybeSingle();
  if (rosterError || !roster) return reply({ error: "School not found" }, 404);
  const { data: existing, error: mappingError } = await client.from("school_national_logins")
    .select("user_id").eq("national_number", number).maybeSingle();
  if (mappingError) return reply({ error: "Could not verify existing account" }, 500);
  const email = "school-" + number + "@accounts.example.org";
  if (body.action === "rotate") {
    if (!existing) return reply({ status: "skipped" });
    const target = await client.auth.admin.getUserById(existing.user_id);
    if (target.error) return reply({ error: "Could not verify the target account" }, 409);
    if (target.data.user?.email !== email) return reply({ status: "skipped" });
    const prefix = Array.from(roster.name.normalize("NFC").matchAll(/\p{L}/gu), (match) => match[0]).slice(0, 2).join("");
    const replacement = body.password;
    if (typeof replacement !== "string" || Array.from(replacement).length !== 12 ||
      !replacement.startsWith(prefix) || !/^[ABCDEFGHJKLMabcdefghjkmn23456789]{10}$/.test(replacement.slice(prefix.length)) ||
      !/[A-Z]/.test(replacement.slice(prefix.length)) || !/[a-z]/.test(replacement.slice(prefix.length)) || !/[2-9]/.test(replacement.slice(prefix.length)) || replacement.includes(number)) {
      return reply({ error: "Invalid temporary password" }, 400);
    }
    const changed = await client.auth.admin.updateUserById(existing.user_id, { password: replacement });
    if (changed.error) return reply({ error: "Could not change this password" }, 409);
    return reply({ status: "rotated" });
  }
  if (body.action && body.action !== "create") return reply({ error: "Unknown action" }, 400);
  if (existing) return reply({ status: "already_linked" });

  let password: string;
  do {
    password = "A!" + Array.from(crypto.getRandomValues(new Uint8Array(18)), (value) => value.toString(16).padStart(2, "0")).join("") + "z";
  } while (password.includes(number));
  const auth = await client.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { school_name: roster.name },
  });
  const created = auth.data.user;
  if (auth.error || !created) return reply({ error: "Could not create school account; check for an existing entry" }, 409);

  try {
    const schoolRole = await client.from("user_roles").insert({ user_id: created.id, role: "school" });
    if (schoolRole.error) throw schoolRole.error;
    const adminClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      ...options, global: { headers: { Authorization: "Bearer " + token } },
    });
    const link = await adminClient.rpc("link_school_national_login", { p_number: number, p_user: created.id });
    if (link.error) throw link.error;
  } catch {
    const rollback = await client.auth.admin.deleteUser(created.id);
    return reply({ error: rollback.error ? "Link failed; administrator must review new account" : "School link failed; account rolled back" }, 409);
  }

  return reply({ status: "created", school: roster.name, number, temporary_password: password });
});
