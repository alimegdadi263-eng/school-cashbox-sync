import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type InventoryLine = {
  category: string;
  name: string;
  balance: number;
  existing: number;
  shortage: number;
  surplus: number;
  disposal: number;
};

export type ReportKind = "inventory" | "feedback" | "request" | "reply" | "school_message" | "directorate_message" | "school_register" | "library_register";
export type InventoryReport = {
  id: string;
  sender_id?: string;
  is_education_circular?: boolean;
  kind: ReportKind;
  note: string;
  parent_id: string | null;
  items: Json;
  created_at: string;
};

export type SavedSchoolRegister = { key: string; label: string; items: InventoryLine[] };
export type InventorySchool = { code: string; name: string };

export async function loadInventoryAccess(userId: string) {
  const [member, schools] = await Promise.all([
    supabase.from("inventory_members").select("school_code,directorate_code").eq("user_id", userId).maybeSingle(),
    supabase.from("inventory_schools").select("code,name").order("name").order("code"),
  ]);
  if (member.error || schools.error) throw member.error ?? schools.error;
  return { member: member.data, schools: schools.data ?? [] };
}

export type InventorySubmission = {
  report_id: string;
  target_school: string;
  report_kind: ReportKind;
  report_note: string;
  report_items: InventoryLine[];
  reply_to?: string;
};
