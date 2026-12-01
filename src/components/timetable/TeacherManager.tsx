import { useAuth } from "@/hooks/useAuth";
import { timetableStorageKey } from "@/lib/timetableStorage";
import { useState, useEffect } from "react";
import { useTimetable } from "@/context/TimetableContext";
import type { Teacher, SubjectAssignment, BlockedPeriod } from "@/types/timetable";
import { CLASS_NAMES, SECTIONS, DEFAULT_SUBJECTS, SECONDARY_CLASSES, normalizeSubjectName } from "@/types/timetable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Edit, UserPlus, X, Upload, FileSpreadsheet, FileText, Download } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import BlockedPeriodsEditor from "./BlockedPeriodsEditor";
import * as ExcelJS from "exceljs";
import { parseFullTimetableGrid } from "@/lib/importTimetableGrid";

const CUSTOM_SUBJECTS_KEY = "school_custom_subjects";

export default function TeacherManager() {
  const { user } = useAuth();
  const customSubjectsKey = timetableStorageKey(user?.id ?? "signed-out", CUSTOM_SUBJECTS_KEY);
  const branchesKey = timetableStorageKey(user?.id ?? "signed-out", "school_saved_branches");
  const { teachers, addTeacher, addTeachers, importTeachersAndGenerate, importFullTimetable, updateTeacher, removeTeacher, periodsPerDay } = useTimetable();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [subjects, setSubjects] = useState<SubjectAssignment[]>([]);
  const [blockedPeriods, setBlockedPeriods] = useState<BlockedPeriod[]>([]);
  const [newSubject, setNewSubject] = useState("");
  const [editingSubjectIdx, setEditingSubjectIdx] = useState<number | null>(null);
  const [newClass, setNewClass] = useState(CLASS_NAMES[0]);
  const [newSection, setNewSection] = useState(SECTIONS[0]);
  const [newPeriods, setNewPeriods] = useState(3);
  const [newBranch, setNewBranch] = useState("");
  const [customSubjectInput, setCustomSubjectInput] = useState("");
  const [savedBranches, setSavedBranches] = useState<string[]>(() => {
    try {
      const s = localStorage.getItem(branchesKey);
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [customSubjects, setCustomSubjects] = useState<string[]>([]);

  // Load custom subjects from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(customSubjectsKey);
      if (saved) setCustomSubjects(JSON.parse(saved));
    } catch {}
  }, []);

  const allSubjects = [...DEFAULT_SUBJECTS, ...customSubjects];

  const addCustomSubject = () => {
    const trimmed = customSubjectInput.trim();
    if (!trimmed) return;
    if (allSubjects.includes(trimmed)) {
      toast({ title: "المادة موجودة بالفعل", variant: "destructive" });
      return;
    }
    const updated = [...customSubjects, trimmed];
    setCustomSubjects(updated);
    localStorage.setItem(customSubjectsKey, JSON.stringify(updated));
    setNewSubject(trimmed);
    setCustomSubjectInput("");
    toast({ title: `تمت إضافة المادة: ${trimmed}` });
  };

  const resetForm = () => {
    setName("");
    setPhone("");
    setSubjects([]);
    setBlockedPeriods([]);
    setNewSubject("");
    setNewClass(CLASS_NAMES[0]);
    setNewSection(SECTIONS[0]);
    setNewPeriods(3);
    setEditingSubjectIdx(null);
    setEditingTeacher(null);
  };

  const openAdd = () => {
    resetForm();
    setDialogOpen(true);
  };

  const openEdit = (t: Teacher) => {
    setEditingTeacher(t);
    setName(t.name);
    setPhone(t.phone || "");
    setSubjects([...t.subjects]);
    setBlockedPeriods([...(t.blockedPeriods || [])]);
    setDialogOpen(true);
  };

  const addSubjectRow = () => {
    if (!newSubject.trim()) {
      toast({ title: "أدخل اسم المادة", variant: "destructive" });
      return;
    }
    const normalized = normalizeSubjectName(newSubject.trim());
    const row: SubjectAssignment = {
      subjectName: normalized,
      className: newClass,
      section: newSection,
      branch: SECONDARY_CLASSES.includes(newClass) ? newBranch : undefined,
      periodsPerWeek: newPeriods,
    };
    if (editingSubjectIdx !== null) {
      setSubjects(subjects.map((s, i) => (i === editingSubjectIdx ? row : s)));
      setEditingSubjectIdx(null);
      toast({ title: "تم تعديل المادة" });
    } else {
      setSubjects([...subjects, row]);
    }
    setNewSubject("");
  };

  const startEditSubject = (idx: number) => {
    const s = subjects[idx];
    setEditingSubjectIdx(idx);
    setNewSubject(s.subjectName);
    setNewClass(s.className);
    setNewSection(s.section);
    setNewBranch(s.branch || "");
    setNewPeriods(s.periodsPerWeek);
  };

  const cancelEditSubject = () => {
    setEditingSubjectIdx(null);
    setNewSubject("");
    setNewBranch("");
    setNewPeriods(3);
  };

  const removeSubjectRow = (idx: number) => {
    setSubjects(subjects.filter((_, i) => i !== idx));
    if (editingSubjectIdx === idx) cancelEditSubject();
  };


  const handleSave = () => {
    if (!name.trim()) {
      toast({ title: "أدخل اسم المعلم", variant: "destructive" });
      return;
    }

    if (editingTeacher) {
      updateTeacher({ ...editingTeacher, name: name.trim(), phone: phone.trim(), subjects, blockedPeriods });
      toast({ title: "تم تحديث المعلم بنجاح" });
    } else {
      addTeacher({ id: crypto.randomUUID(), name: name.trim(), phone: phone.trim(), subjects, blockedPeriods });
      toast({ title: "تم إضافة المعلم بنجاح" });
    }
    setDialogOpen(false);
    resetForm();
  };

  const handleDelete = (id: string) => {
    removeTeacher(id);
    toast({ title: "تم حذف المعلم" });
  };

  const getExcelCellText = (value: ExcelJS.CellValue | null | undefined): string => {
    if (value == null) return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value).trim();
    }
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "object") {
      if ("text" in value && typeof value.text === "string") return value.text.trim();
      if ("richText" in value && Array.isArray(value.richText)) {
        return value.richText.map(part => part.text || "").join("").trim();
      }
      if ("result" in value && value.result != null) return String(value.result).trim();
      if ("formula" in value && value.formula) return String(value.formula).trim();
    }
    return String(value).trim();
  };

  /** تحويل ورقة Excel إلى شبكة نصوص (يشمل الخلايا المدمجة) */
  const gridFromWorksheet = (ws: ExcelJS.Worksheet): string[][] => {
    const grid: string[][] = [];
    const maxCol = Math.max(ws.columnCount || 0, 8);
    ws.eachRow({ includeEmpty: true }, (row, rowNum) => {
      const values: string[] = [];
      for (let c = 1; c <= maxCol; c++) values.push(getExcelCellText(row.getCell(c).value));
      grid[rowNum - 1] = values;
    });
    for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = [];
    return grid;
  };

  /** ملفات .xls المصدَّرة من أنظمة أخرى تكون غالباً جداول HTML */
  const gridFromHtml = (text: string): string[][] => {
    if (!/<t(able|r)/i.test(text)) return [];
    const doc = new DOMParser().parseFromString(text, "text/html");
    const rows = Array.from(doc.querySelectorAll("tr"));
    return rows.map(tr =>
      Array.from(tr.querySelectorAll("td,th")).flatMap(cell => {
        const span = Number((cell as HTMLTableCellElement).getAttribute("colspan") || 1) || 1;
        const value = (cell.textContent || "").replace(/\s+/g, " ").trim();
        return Array.from({ length: span }, () => value);
      })
    );
  };

  /** تفكيك عنوان الصف مثل: "الأول أ" أو "الصف الأول / أ" */
  const parseClassLabel = (label: string): { className: string; section: string } | null => {
    const cleaned = label.replace(/الصف/g, " ").replace(/[/\\-]/g, " ").replace(/\s+/g, " ").trim();
    if (!cleaned) return null;
    const parts = cleaned.split(" ");
    const last = parts[parts.length - 1];
    if (parts.length > 1 && SECTIONS.includes(last)) {
      return { className: parts.slice(0, -1).join(" "), section: last };
    }
    return { className: cleaned, section: "أ" };
  };

  /** قراءة "جدول توزيع المباحث بين المعلمين" (صفوف = معلمون، أعمدة = صفوف دراسية) */
  const parseMatrixGrid = (grid: string[][]): Teacher[] => {
    let headRow = -1;
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r] || [];
      const subjectCells = row.filter(v => v === "المبحث").length;
      const countCells = row.filter(v => v.includes("عدد الحصص")).length;
      if (subjectCells >= 1 && countCells >= 1) { headRow = r; break; }
    }
    if (headRow < 1) return [];

    const labelRow = grid[headRow - 1] || [];
    const headerCells = grid[headRow] || [];
    let nameCol = headerCells.findIndex(v => v.includes("اسم المعلم"));
    if (nameCol < 0) nameCol = labelRow.findIndex(v => v.includes("اسم المعلم"));
    if (nameCol < 0) return [];

    const classCols: { col: number; className: string; section: string }[] = [];
    headerCells.forEach((value, col) => {
      if (value !== "المبحث") return;
      const parsed = parseClassLabel(labelRow[col] || "");
      if (parsed) classCols.push({ col, ...parsed });
    });
    if (classCols.length === 0) return [];

    const teachers: Teacher[] = [];
    for (let r = headRow + 1; r < grid.length; r++) {
      const row = grid[r] || [];
      const teacherName = (row[nameCol] || "").trim();
      if (!teacherName) continue;
      if (/إجمالي|المجموع|مجموع النصاب|اسم المعلم/.test(teacherName)) continue;

      const teacher: Teacher = { id: crypto.randomUUID(), name: teacherName, subjects: [], blockedPeriods: [] };
      classCols.forEach(({ col, className, section }) => {
        const subjectText = (row[col] || "").trim();
        const total = Number(String(row[col + 1] || "").replace(/[^\d.]/g, "")) || 0;
        if (!subjectText || total <= 0) return;
        const names = subjectText.split("/").map(s => normalizeSubjectName(s.trim())).filter(Boolean);
        if (names.length === 0) return;
        const base = Math.floor(total / names.length);
        names.forEach((subjectName, i) => {
          const periods = i === 0 ? total - base * (names.length - 1) : base;
          if (periods > 0) teacher.subjects.push({ subjectName, className, section, periodsPerWeek: periods });
        });
      });
      if (teacher.subjects.length > 0) teachers.push(teacher);
    }
    return teachers;
  };

  // Import teachers from Excel - supports exported format exactly and merged variants
  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>, mode: "append" | "replace" = "append") => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      let grid: string[][] = [];
      try {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buffer);
        for (const sheet of wb.worksheets) {
          const candidate = gridFromWorksheet(sheet);
          if (candidate.some(row => row.some(v => v))) { grid = candidate; break; }
        }
      } catch {
        grid = [];
      }
      if (grid.length === 0) {
        grid = gridFromHtml(new TextDecoder("utf-8").decode(buffer));
      }
      if (grid.length === 0) {
        throw new Error("تعذر قراءة الملف. احفظه بصيغة Excel (.xlsx) وأعد المحاولة.");
      }

      // 0) ملحفة جاهزة (جدول ترتيب الدروس): تُستورد كما هي بدون توليد
      const full = parseFullTimetableGrid(grid);
      if (full) {
        const newSubjects = new Set<string>();
        full.teachers.forEach(t => t.subjects.forEach(s => {
          if (!allSubjects.includes(s.subjectName)) newSubjects.add(s.subjectName);
        }));
        if (newSubjects.size > 0) {
          const updatedCustom = [...customSubjects, ...Array.from(newSubjects)];
          setCustomSubjects(updatedCustom);
          localStorage.setItem(customSubjectsKey, JSON.stringify(updatedCustom));
        }
        importFullTimetable(full.teachers, full.timetable, full.periodsPerDay);
        toast({
          title: "تم استيراد الجدول وبناء الملحفة ✅",
          description: `${full.teachers.length} معلم/ة — ${full.cellsCount} حصة — ${full.periodsPerDay} حصص يومياً`,
        });
        e.target.value = "";
        return;
      }

      const importedMap = new Map<string, Teacher>();

      // 1) محاولة قراءة جدول المباحث (مصفوفة معلمين × صفوف)
      parseMatrixGrid(grid).forEach(teacher => importedMap.set(teacher.name, teacher));

      const customColumns = {
        teacher: 1,
        subject: 2,
        className: 3,
        section: 4,
        periods: 5,
        branch: 6,
      };

      let headerRow = 1;
      let exportColumns: { teacher: number; subject: number; classSection: number; periods: number } | null = null;

      if (importedMap.size === 0) {
        grid.forEach((row, rowIdx) => {
          if (exportColumns) return;
          const rowNum = rowIdx + 1;
          const values = row;

          const teacherIdx = values.findIndex(val => val.includes("اسم المعلم"));
          const subjectIdx = values.findIndex(val => val === "المادة" || val === "المبحث");
          const classSectionIdx = values.findIndex(val => val === "الصف/الشعبة" || val === "الصف / الشعبة");
          const periodsIdx = values.findIndex(val => val.includes("الحصص الأسبوعية") || val.includes("عدد الحصص"));

          if (teacherIdx >= 0 && subjectIdx >= 0 && classSectionIdx >= 0 && periodsIdx >= 0) {
            headerRow = rowNum;
            exportColumns = {
              teacher: teacherIdx + 1,
              subject: subjectIdx + 1,
              classSection: classSectionIdx + 1,
              periods: periodsIdx + 1,
            };
          } else if (teacherIdx >= 0 || subjectIdx >= 0) {
            headerRow = rowNum;
          }
        });
      }

      let lastTeacherName = "";

      if (importedMap.size === 0) grid.forEach((row, rowIdx) => {
        const rowNum = rowIdx + 1;
        if (rowNum <= headerRow) return;

        const rowValues = row;
        if (rowValues.every(val => !val)) return;

        const isSummaryRow = rowValues.some(val => val.includes("إجمالي المعلمين") || val.includes("إجمالي الحصص") || val.includes("المجموع"));
        if (isSummaryRow) return;

        let teacherName = "";
        let subjectName = "";
        let className = "";
        let section = "أ";
        let branch = "";
        let periods = 0;

        if (exportColumns) {
          teacherName = rowValues[exportColumns.teacher - 1] || lastTeacherName;
          subjectName = rowValues[exportColumns.subject - 1] || "";
          const classSection = rowValues[exportColumns.classSection - 1] || "";
          periods = Number(String(rowValues[exportColumns.periods - 1] || "").replace(/[^\d.]/g, "")) || 0;

          const parsedLabel = parseClassLabel(classSection);
          className = parsedLabel?.className || "";
          section = parsedLabel?.section || "أ";
        } else {
          teacherName = rowValues[customColumns.teacher - 1] || lastTeacherName;
          subjectName = rowValues[customColumns.subject - 1] || "";
          className = rowValues[customColumns.className - 1] || "";
          section = rowValues[customColumns.section - 1] || "أ";
          periods = Number(String(rowValues[customColumns.periods - 1] || "").replace(/[^\d.]/g, "")) || 0;
          branch = rowValues[customColumns.branch - 1] || "";
        }

        teacherName = teacherName.trim();
        subjectName = normalizeSubjectName(subjectName.trim());
        className = className.replace(/الصف/g, "").trim();
        section = section.trim() || "أ";
        branch = branch.trim();

        if (!teacherName) return;
        lastTeacherName = teacherName;
        if (!subjectName || !className || periods <= 0) return;

        let teacher = importedMap.get(teacherName);
        if (!teacher) {
          teacher = { id: crypto.randomUUID(), name: teacherName, subjects: [], blockedPeriods: [] };
          importedMap.set(teacherName, teacher);
        }

        const duplicateSubject = teacher.subjects.some(subject =>
          subject.subjectName === subjectName &&
          subject.className === className &&
          subject.section === section &&
          (subject.branch || "") === (branch || "") &&
          subject.periodsPerWeek === periods
        );

        if (!duplicateSubject) {
          teacher.subjects.push({
            subjectName,
            className,
            section,
            branch: branch || undefined,
            periodsPerWeek: periods,
          });
        }
      });

      const imported = Array.from(importedMap.values()).filter(teacher => teacher.subjects.length > 0);

      const newSubjectsSet = new Set<string>();
      imported.forEach(t => t.subjects.forEach(s => {
        if (!allSubjects.includes(s.subjectName) && !newSubjectsSet.has(s.subjectName)) {
          newSubjectsSet.add(s.subjectName);
        }
      }));
      if (newSubjectsSet.size > 0) {
        const updatedCustom = [...customSubjects, ...Array.from(newSubjectsSet)];
        setCustomSubjects(updatedCustom);
        localStorage.setItem(customSubjectsKey, JSON.stringify(updatedCustom));
      }

      if (imported.length === 0) {
        toast({ title: "لم يتم العثور على بيانات معلمين في الملف", variant: "destructive" });
        e.target.value = "";
        return;
      }

      const countPeriods = (list: Teacher[]) =>
        list.reduce((sum, t) => sum + t.subjects.reduce((s, sub) => s + sub.periodsPerWeek, 0), 0);
      const countSubjects = (list: Teacher[]) => list.reduce((sum, t) => sum + t.subjects.length, 0);

      if (mode === "replace") {
        // استيراد جدول المباحث: استبدال كل المعلمين وتوليد الملحفة مباشرة
        importTeachersAndGenerate(imported);
        toast({
          title: `تم استيراد جدول المباحث وتوليد الملحفة ✅`,
          description: `${imported.length} معلم — ${countSubjects(imported)} مادة — ${countPeriods(imported)} حصة`,
        });
        e.target.value = "";
        return;
      }

      let skipped = 0;
      const toAdd = imported.filter(t => {
        if (teachers.some(existing => existing.name === t.name)) {
          skipped++;
          return false;
        }
        return true;
      });

      // إضافة دفعة واحدة: مزامنة الجدول مرة واحدة فقط (بدون أخطاء تراكمية)
      addTeachers(toAdd);

      let msg = `تم استيراد ${toAdd.length} معلم (${countSubjects(toAdd)} مادة، ${countPeriods(toAdd)} حصة)`;
      if (skipped > 0) msg += ` - تم تخطي ${skipped} معلم مكرر`;

      toast({ title: msg });
    } catch (err) {
      toast({ title: "خطأ في استيراد الملف", description: String(err), variant: "destructive" });
    }
    e.target.value = "";
  };

  // Export teachers to Excel (same format as import)
  const handleExportExcel = async () => {
    if (teachers.length === 0) {
      toast({ title: "لا يوجد معلمون للتصدير", variant: "destructive" });
      return;
    }
    try {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("كشف الأنصبة");
      ws.views = [{ rightToLeft: true }];

      const border: Partial<ExcelJS.Borders> = {
        top: { style: "thin" }, bottom: { style: "thin" },
        left: { style: "thin" }, right: { style: "thin" },
      };
      const fontName = "Traditional Arabic";

      // Title
      const titleRow = ws.addRow(["كشف أنصبة المعلمين"]);
      ws.mergeCells(1, 1, 1, 6);
      titleRow.getCell(1).font = { name: fontName, bold: true, size: 16, color: { argb: "FF2B3A55" } };
      titleRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
      titleRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4A84B" } };
      titleRow.height = 35;

      ws.addRow([]);

      // Headers - same format as import
      const headerRow = ws.addRow(["م", "اسم المعلم/ة", "المادة", "الصف/الشعبة", "الحصص الأسبوعية", "إجمالي الأنصبة"]);
      headerRow.height = 30;
      headerRow.eachCell(c => {
        c.font = { name: fontName, bold: true, size: 12, color: { argb: "FFFFFFFF" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B3A55" } };
        c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        c.border = border;
      });

      let rowNum = 0;
      for (const teacher of teachers) {
        const totalPeriods = teacher.subjects.reduce((sum, s) => sum + s.periodsPerWeek, 0);

        if (teacher.subjects.length === 0) {
          rowNum++;
          const row = ws.addRow([rowNum, teacher.name, "—", "—", 0, 0]);
          row.eachCell(c => { c.font = { name: fontName, size: 11 }; c.border = border; c.alignment = { horizontal: "center", vertical: "middle" }; });
          continue;
        }

        for (let si = 0; si < teacher.subjects.length; si++) {
          const s = teacher.subjects[si];
          const isFirst = si === 0;
          if (isFirst) rowNum++;
          const row = ws.addRow([
            isFirst ? rowNum : "",
            isFirst ? teacher.name : "",
            s.subjectName,
            `${s.className}/${s.section}`,
            s.periodsPerWeek,
            isFirst ? totalPeriods : "",
          ]);
          row.eachCell((c, colNum) => {
            c.font = { name: fontName, size: 11, bold: (colNum === 6 && isFirst) };
            c.border = border;
            c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          });
        }

        if (teacher.subjects.length > 1) {
          const startR = ws.rowCount - teacher.subjects.length + 1;
          const endR = ws.rowCount;
          ws.mergeCells(startR, 1, endR, 1);
          ws.mergeCells(startR, 2, endR, 2);
          ws.mergeCells(startR, 6, endR, 6);
        }
      }

      // Summary
      ws.addRow([]);
      const summaryRow = ws.addRow(["", `إجمالي المعلمين: ${teachers.length}`, "", "", "", `إجمالي الحصص: ${teachers.reduce((s, t) => s + t.subjects.reduce((ss, sub) => ss + sub.periodsPerWeek, 0), 0)}`]);
      summaryRow.eachCell(c => {
        c.font = { name: fontName, bold: true, size: 12 };
        c.alignment = { horizontal: "center", vertical: "middle" };
      });

      ws.getColumn(1).width = 6;
      ws.getColumn(2).width = 25;
      ws.getColumn(3).width = 20;
      ws.getColumn(4).width = 18;
      ws.getColumn(5).width = 18;
      ws.getColumn(6).width = 18;

      const { saveAs } = await import("file-saver");
      const buffer = await wb.xlsx.writeBuffer();
      saveAs(new Blob([buffer]), `كشف_أنصبة_المعلمين.xlsx`);
      toast({ title: "تم تصدير كشف الأنصبة بنجاح" });
    } catch (err) {
      toast({ title: "خطأ في التصدير", description: String(err), variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg">إدارة المعلمين</CardTitle>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={teachers.length === 0}>
            <Download className="w-4 h-4 ml-1" />
            تصدير Excel
          </Button>
          <label className="cursor-pointer">
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={e => handleImportExcel(e, "append")} />
            <Button variant="outline" size="sm" asChild>
              <span>
                <Upload className="w-4 h-4 ml-1" />
                استيراد Excel
              </span>
            </Button>
          </label>
          <label className="cursor-pointer">
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={e => handleImportExcel(e, "replace")} />
            <Button variant="default" size="sm" asChild>
              <span>
                <FileSpreadsheet className="w-4 h-4 ml-1" />
                استيراد جدول المباحث + توليد الملحفة
              </span>
            </Button>
          </label>
          <Button onClick={openAdd} size="sm">
            <UserPlus className="w-4 h-4 ml-2" />
            إضافة معلم
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {teachers.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">لا يوجد معلمون بعد. أضف معلماً للبدء.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">المعلم</TableHead>
                <TableHead className="text-right">الهاتف</TableHead>
                <TableHead className="text-right">المواد والصفوف</TableHead>
                <TableHead className="text-right">إجمالي الحصص</TableHead>
                <TableHead className="text-right">إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {teachers.map(t => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell dir="ltr" className="text-right text-xs">{t.phone || "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {t.subjects.length === 0 ? (
                        <span className="text-xs text-muted-foreground">بدون حصص (إداري)</span>
                      ) : (
                        t.subjects.map((s, i) => (
                          <span key={i} className="inline-block bg-secondary text-secondary-foreground text-xs px-2 py-0.5 rounded">
                            {s.subjectName} - {s.className}{s.branch ? ` ${s.branch}` : ''}/{s.section} ({s.periodsPerWeek})
                          </span>
                        ))
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{t.subjects.reduce((sum, s) => sum + s.periodsPerWeek, 0)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(t)}>
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(t.id)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTeacher ? "تعديل معلم" : "إضافة معلم جديد"}</DialogTitle>
            <DialogDescription>أدخل البيانات، ويمكن الحفظ دون مواد للمعلم الإداري</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>اسم المعلم</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="اسم المعلم" />
              </div>
              <div>
                <Label>رقم الهاتف (اختياري)</Label>
                <Input
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="مثال: 0790000000"
                  inputMode="tel"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="border rounded-lg p-4 space-y-3">
              <Label className="text-base font-semibold">المواد الدراسية</Label>
              
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
                <div>
                  <Label className="text-xs">المادة</Label>
                  <Select value={newSubject} onValueChange={setNewSubject}>
                    <SelectTrigger><SelectValue placeholder="اختر المادة" /></SelectTrigger>
                    <SelectContent>
                      {allSubjects.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">الصف</Label>
                  <Select value={newClass} onValueChange={v => { setNewClass(v); if (!SECONDARY_CLASSES.includes(v)) setNewBranch(""); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CLASS_NAMES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {SECONDARY_CLASSES.includes(newClass) && (
                  <div>
                    <Label className="text-xs">الحقل</Label>
                    <div className="relative">
                      <Input
                        value={newBranch}
                        onChange={e => setNewBranch(e.target.value)}
                        onBlur={() => {
                          const trimmed = newBranch.trim();
                          if (trimmed && !savedBranches.includes(trimmed)) {
                            const updated = [...savedBranches, trimmed];
                            setSavedBranches(updated);
                            localStorage.setItem(branchesKey, JSON.stringify(updated));
                          }
                        }}
                        placeholder="ادخل اسم الحقل"
                        list="branch-suggestions"
                        className="h-9"
                      />
                      <datalist id="branch-suggestions">
                        {savedBranches.map(b => <option key={b} value={b} />)}
                      </datalist>
                    </div>
                  </div>
                )}
                <div>
                  <Label className="text-xs">الشعبة</Label>
                  <Select value={newSection} onValueChange={setNewSection}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SECTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">حصص/أسبوع</Label>
                  <Input type="number" min={1} max={35} value={newPeriods} onChange={e => setNewPeriods(Number(e.target.value))} />
                </div>
                <div className="flex gap-1 self-end">
                  <Button onClick={addSubjectRow} size="sm">
                    {editingSubjectIdx !== null ? "حفظ" : <Plus className="w-4 h-4" />}
                  </Button>
                  {editingSubjectIdx !== null && (
                    <Button onClick={cancelEditSubject} size="sm" variant="outline">إلغاء</Button>
                  )}
                </div>
              </div>


              {/* إضافة مادة جديدة */}
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Label className="text-xs text-muted-foreground">إضافة مادة غير موجودة بالقائمة</Label>
                  <Input
                    value={customSubjectInput}
                    onChange={e => setCustomSubjectInput(e.target.value)}
                    placeholder="اسم المادة الجديدة..."
                    onKeyDown={e => e.key === "Enter" && addCustomSubject()}
                  />
                </div>
                <Button onClick={addCustomSubject} size="sm" variant="outline" className="self-end">
                  <Plus className="w-4 h-4 ml-1" /> إضافة للقائمة
                </Button>
              </div>

              {subjects.length > 0 && (
                <div className="space-y-1 mt-2">
                  {subjects.map((s, i) => (
                    <div key={i} className={`flex items-center justify-between px-3 py-1.5 rounded text-sm ${editingSubjectIdx === i ? "bg-primary/10 ring-1 ring-primary" : "bg-muted"}`}>
                      <span>{s.subjectName} - الصف {s.className}{s.branch ? ` ${s.branch}` : ''} / شعبة {s.section} ({s.periodsPerWeek} حصص)</span>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => startEditSubject(i)}>
                          <Edit className="w-3 h-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeSubjectRow(i)}>
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  ))}

                </div>
              )}
            </div>

            <BlockedPeriodsEditor
              periodsPerDay={periodsPerDay}
              blockedPeriods={blockedPeriods}
              onChange={setBlockedPeriods}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>إلغاء</Button>
            <Button onClick={handleSave}>{editingTeacher ? "حفظ التعديلات" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
