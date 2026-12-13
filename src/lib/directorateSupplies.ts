import type { Tables } from "@/integrations/supabase/types";

export type Duty = Tables<"directorate_staff">["duty"];
export type Material = Tables<"directorate_materials">;
export type Register = Material["register"];
export type Movement = Tables<"directorate_movements">;

export const staffDuties: Record<Duty, { title: string; name: string }> = {
  head: { title: "رئيس قسم اللوازم", name: "محمد زين الهياجنة" },
  custody: { title: "أمين العهدة", name: "أحمد النمرات" },
  supplies: { title: "أمين اللوازم", name: "أمين العزام" },
  records: { title: "السجلات", name: "سمية النمرات" },
};

export const directorateStaffRoles = {
  director: { title: "مدير التربية والتعليم", name: "الدكتور زياد الجراح" },
  ...staffDuties,
};

export type StaffNameRole = keyof typeof directorateStaffRoles;
export type StaffNames = Partial<Record<StaffNameRole, string>>;

export const registerNames: Record<Register, string> = {
  furniture: "سجل الأثاث",
  seals: "سجل الأختام",
  consumables: "سجل الاستهلاك",
  licenses: "سجل الرخص والوصولات والقسائم ذات القيمة المالية",
  nutrition: "سجل التغذية",
};

export const ammanDate = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
