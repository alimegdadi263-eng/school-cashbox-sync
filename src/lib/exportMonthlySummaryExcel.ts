import ExcelJS from "exceljs";
import { FinanceState } from "@/types/finance";
import { ARABIC_MONTHS, monthlySummaryExportRows } from "./monthlySummaryUtils";
import { addOfficialLogoToExcel } from "@/lib/officialBranding";

export async function exportMonthlySummaryExcel(state: FinanceState, selectedMonthIndex: number) {
  const selectedMonth = ARABIC_MONTHS[selectedMonthIndex] || state.currentMonth;

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("خلاصة الحسابات", {
    views: [{ rightToLeft: true }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin" }, bottom: { style: "thin" },
    left: { style: "thin" }, right: { style: "thin" },
  };
  const centerAlign: Partial<ExcelJS.Alignment> = { horizontal: "center", vertical: "middle", wrapText: true };
  const rightAlign: Partial<ExcelJS.Alignment> = { horizontal: "right", vertical: "middle", wrapText: true };
  const headerFill: ExcelJS.FillPattern = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B4F72" } };
  const subHeaderFill: ExcelJS.FillPattern = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2471A3" } };
  const lightFill: ExcelJS.FillPattern = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD6EAF8" } };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" }, size: 11, name: "Arial" };
  const subFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" }, size: 9, name: "Arial" };
  const bodyFont: Partial<ExcelJS.Font> = { size: 10, name: "Arial" };
  const boldBodyFont: Partial<ExcelJS.Font> = { size: 10, name: "Arial", bold: true };

  const totalCols = 13;

  // الشعار في المنتصف فوق العنوان
  ws.getRow(1).height = 58;
  addOfficialLogoToExcel(wb, ws, 6, 0, 72);

  // Header rows
  const r1 = ws.addRow(["وزارة التربية والتعليم وتنمية الموارد البشرية"]);
  ws.mergeCells(r1.number, 1, r1.number, totalCols);
  r1.getCell(1).font = { bold: true, size: 14, name: "Arial" };
  r1.getCell(1).alignment = centerAlign;
  r1.height = 25;

  const r2 = ws.addRow([`مديرية التربية والتعليم / ${state.directorateName || ".................."}`]);
  ws.mergeCells(r2.number, 1, r2.number, totalCols);
  r2.getCell(1).font = { bold: true, size: 12, name: "Arial" };
  r2.getCell(1).alignment = centerAlign;
  r2.height = 22;

  const r3 = ws.addRow([`اسم المدرسة: ${state.schoolName}    رقم الملف: (    )`]);
  ws.mergeCells(r3.number, 1, r3.number, totalCols);
  r3.getCell(1).font = { bold: true, size: 11, name: "Arial" };
  r3.getCell(1).alignment = rightAlign;
  r3.height = 22;

  const r4 = ws.addRow([`خلاصة الحسابات الشهرية لشهر ${selectedMonth} من عام ${state.currentYear}`]);
  ws.mergeCells(r4.number, 1, r4.number, totalCols);
  r4.getCell(1).font = { bold: true, size: 13, name: "Arial" };
  r4.getCell(1).alignment = centerAlign;
  r4.getCell(1).fill = lightFill;
  r4.height = 28;

  // Table headers
  const h1Vals = ["الحساب", "الرصيد المدور في بداية كل شهر", "", "", "", "المقبوضات خلال الشهر", "", "المدفوع خلال الشهر", "", "الرصيد المدور في نهاية الشهر", "", "", ""];
  const h1 = ws.addRow(h1Vals);
  h1.height = 28;
  ws.mergeCells(h1.number, 1, h1.number + 2, 1);
  ws.mergeCells(h1.number, 2, h1.number, 5);
  ws.mergeCells(h1.number, 6, h1.number, 7);
  ws.mergeCells(h1.number, 8, h1.number, 9);
  ws.mergeCells(h1.number, 10, h1.number, 13);

  const h2Vals = ["", "من", "", "إلى", "", "من", "", "إلى", "", "من", "", "إلى", ""];
  const h2 = ws.addRow(h2Vals);
  h2.height = 22;
  ws.mergeCells(h2.number, 2, h2.number, 3);
  ws.mergeCells(h2.number, 4, h2.number, 5);
  ws.mergeCells(h2.number, 6, h2.number, 7);
  ws.mergeCells(h2.number, 8, h2.number, 9);
  ws.mergeCells(h2.number, 10, h2.number, 11);
  ws.mergeCells(h2.number, 12, h2.number, 13);

  const h3Vals = ["", "فلس", "دينار", "فلس", "دينار", "فلس", "دينار", "فلس", "دينار", "فلس", "دينار", "فلس", "دينار"];
  const h3 = ws.addRow(h3Vals);
  h3.height = 20;

  [h1, h2, h3].forEach((row, ri) => {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = ri === 0 ? headerFill : subHeaderFill;
      cell.font = ri === 0 ? headerFont : subFont;
      cell.alignment = centerAlign;
      cell.border = thinBorder;
    });
  });

  const rows = monthlySummaryExportRows(state, selectedMonthIndex);
  rows.forEach(({ label, values }, index) => {
    const total = index === rows.length - 1;
    const row = ws.addRow([label, ...values]);
    row.height = total ? 26 : 22;
    row.eachCell({ includeEmpty: true }, (cell, colNum) => {
      cell.font = total ? { ...boldBodyFont, size: 11 } : colNum === 1 ? boldBodyFont : bodyFont;
      cell.alignment = colNum === 1 ? rightAlign : centerAlign;
      cell.border = thinBorder;
      if (colNum % 2 === 0) cell.numFmt = "000";
      if (total) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEAF2F8" } };
    });
  });

  // Notes & signatures
  ws.addRow([]);
  const n1 = ws.addRow(["ملاحظات:"]);
  ws.mergeCells(n1.number, 1, n1.number, totalCols);
  n1.getCell(1).font = { bold: true, size: 10, name: "Arial" };

  const n2 = ws.addRow(["1. يجب أن تساوي مجموع الأرصدة المدينة والدائنة في بداية كل شهر."]);
  ws.mergeCells(n2.number, 1, n2.number, totalCols);
  n2.getCell(1).font = { size: 9, name: "Arial" };

  const n3 = ws.addRow(["2. يجب تحقيق المعادلة التالية: الرصيد في نهاية الشهر = الرصيد في بداية الشهر + المقبوض - المدفوع."]);
  ws.mergeCells(n3.number, 1, n3.number, totalCols);
  n3.getCell(1).font = { size: 9, name: "Arial" };

  ws.addRow([]);
  const sig1 = ws.addRow(["مدير المدرسة: " + (state.directorName || "_______________")]);
  ws.mergeCells(sig1.number, 1, sig1.number, 5);
  sig1.getCell(1).font = { bold: true, size: 11, name: "Arial" };
  sig1.getCell(1).alignment = rightAlign;
  sig1.getCell(10).value = "ختم المدرسة";
  sig1.getCell(10).font = { bold: true, size: 11, name: "Arial" };
  sig1.getCell(10).alignment = centerAlign;
  ws.mergeCells(sig1.number, 10, sig1.number, totalCols);

  ws.addRow([]);
  const formRow = ws.addRow(["Form# QF72-3-11 rev.a"]);
  ws.mergeCells(formRow.number, 1, formRow.number, totalCols);
  formRow.getCell(1).font = { size: 8, name: "Arial", italic: true };
  formRow.getCell(1).alignment = { horizontal: "left", vertical: "middle" };

  ws.columns = [
    { width: 18 }, { width: 6 }, { width: 8 }, { width: 6 }, { width: 8 },
    { width: 6 }, { width: 8 }, { width: 6 }, { width: 8 },
    { width: 6 }, { width: 8 }, { width: 6 }, { width: 8 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `خلاصة_الحسابات_${selectedMonth}_${state.currentYear}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
