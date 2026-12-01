export const optionalSchoolSections = [
  { id: "finance", label: "مالية المدرسة ولوحة التحكم", paths: ["/", "/cashbook", "/transaction", "/summary", "/forms", "/sdi-analysis"] },
  { id: "timetable", label: "الجدول المدرسي", paths: ["/timetable"] },
  { id: "exams", label: "جداول الامتحانات", paths: ["/exams"] },
  { id: "settings", label: "الإعدادات", paths: ["/settings"] },
  { id: "ajyal", label: "إضافة أجيال", paths: ["/ajyal-extension"] },
];

const defaultPaths = new Set(["/secretary", "/committees", "/student-absence", "/instructions"]);

export function canOpenSchoolPath(path: string, sections: string[]) {
  const normalized = path.toLowerCase().replace(/\/+$/, "") || "/";
  return defaultPaths.has(normalized) || optionalSchoolSections.some(
    (section) => sections.includes(section.id) && section.paths.includes(normalized),
  );
}
