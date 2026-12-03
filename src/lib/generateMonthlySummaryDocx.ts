import { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, WidthType, AlignmentType, BorderStyle } from "docx";
import { saveAs } from "file-saver";
import { FinanceState } from "@/types/finance";
import { ARABIC_MONTHS, monthlySummaryExportRows } from "./monthlySummaryUtils";
import { officialLogoParagraph } from "@/lib/officialBranding";

const cellBorders = {
  top: { style: BorderStyle.SINGLE, size: 1 },
  bottom: { style: BorderStyle.SINGLE, size: 1 },
  left: { style: BorderStyle.SINGLE, size: 1 },
  right: { style: BorderStyle.SINGLE, size: 1 },
};

const makeCell = (text: string, opts?: {
  bold?: boolean; width?: number; colSpan?: number; rowSpan?: number;
  alignment?: typeof AlignmentType[keyof typeof AlignmentType];
  shading?: string; fontSize?: number;
}) =>
  new TableCell({
    children: [new Paragraph({
      alignment: opts?.alignment || AlignmentType.CENTER,
      bidirectional: true,
      children: [new TextRun({
        text,
        bold: opts?.bold,
        font: "Traditional Arabic",
        size: opts?.fontSize || 22,
        rightToLeft: true,
      })],
    })],
    borders: cellBorders,
    width: opts?.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    columnSpan: opts?.colSpan,
    rowSpan: opts?.rowSpan,
    shading: opts?.shading ? { fill: opts.shading } : undefined,
    verticalAlign: "center" as any,
  });

export async function generateMonthlySummaryDocx(state: FinanceState, selectedMonthIndex: number) {
  const selectedMonth = ARABIC_MONTHS[selectedMonthIndex] || state.currentMonth;

  const headerRow1 = new TableRow({ tableHeader: true, children: [
    makeCell("الحساب", { bold: true, rowSpan: 3, shading: "d9e2f3" }),
    ...[["الرصيد المدور في بداية كل شهر", 4], ["المقبوضات خلال الشهر", 2],
      ["المدفوع خلال الشهر", 2], ["الرصيد المدور في نهاية الشهر", 4]].map(([text, span]) =>
      makeCell(String(text), { bold: true, colSpan: Number(span), shading: "d9e2f3", fontSize: 20 })),
  ] });
  const headerRow2 = new TableRow({ tableHeader: true, children: ["من", "إلى", "من", "إلى", "من", "إلى"]
    .map((text) => makeCell(text, { bold: true, colSpan: 2, shading: "e2efda" })) });
  const headerRow3 = new TableRow({ tableHeader: true, children: Array.from({ length: 12 }, (_, index) =>
    makeCell(index % 2 === 0 ? "فلس" : "دينار", { bold: true, shading: "f2f2f2", fontSize: 18 })) });

  const rows = monthlySummaryExportRows(state, selectedMonthIndex);
  const dataRows = rows.map(({ label, values }, index) => {
    const total = index === rows.length - 1;
    const shading = total ? "d9e2f3" : undefined;
    return new TableRow({ children: [
      makeCell(label, { bold: true, alignment: AlignmentType.RIGHT, shading }),
      ...values.map((value, col) => makeCell(value === "" ? "" : col % 2 === 0
        ? String(value).padStart(3, "0") : String(value), { bold: total, shading, fontSize: 18 })),
    ] });
  });

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: { top: 500, bottom: 500, left: 500, right: 500 },
          size: { orientation: "landscape" as any },
        },
      },
      children: [
        officialLogoParagraph(72, 30),
        new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: true, spacing: { after: 80 }, children: [
          new TextRun({ text: "وزارة التربية والتعليم وتنمية الموارد البشرية", bold: true, font: "Traditional Arabic", size: 28, rightToLeft: true }),
        ]}),
        new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: true, spacing: { after: 80 }, children: [
          new TextRun({ text: `مديرية التربية والتعليم ${state.directorateName}`, bold: true, font: "Traditional Arabic", size: 24, rightToLeft: true }),
        ]}),
        new Paragraph({ bidirectional: true, spacing: { after: 80 }, children: [
          new TextRun({ text: `اسم المدرسة: ${state.schoolName}`, bold: true, font: "Traditional Arabic", size: 24, rightToLeft: true }),
          new TextRun({ text: "                    رقم الملف: (        )", font: "Traditional Arabic", size: 24, rightToLeft: true }),
        ]}),
        new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: true, spacing: { after: 200 }, children: [
          new TextRun({ text: `خلاصة الحسابات الشهرية لشهر ${selectedMonth} من عام ${state.currentYear}`, bold: true, font: "Traditional Arabic", size: 26, rightToLeft: true }),
        ]}),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: true,
          columnWidths: [1900, ...Array(12).fill(720)],
          rows: [headerRow1, headerRow2, headerRow3, ...dataRows],
        }),
        new Paragraph({ spacing: { before: 300 }, bidirectional: true, children: [
          new TextRun({ text: "ملاحظات:", bold: true, font: "Traditional Arabic", size: 22, rightToLeft: true }),
        ]}),
        new Paragraph({ bidirectional: true, children: [
          new TextRun({ text: "1. يجب أن تساوي مجموع الأرصدة المدينة والدائنة في بداية كل شهر.", font: "Traditional Arabic", size: 20, rightToLeft: true }),
        ]}),
        new Paragraph({ bidirectional: true, spacing: { after: 300 }, children: [
          new TextRun({ text: "2. يجب تحقيق المعادلة التالية: الرصيد في نهاية الشهر = الرصيد في بداية الشهر + المقبوض - المدفوع.", font: "Traditional Arabic", size: 20, rightToLeft: true }),
        ]}),
        new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: true, children: [
          new TextRun({ text: "مدير المدرسة", bold: true, font: "Traditional Arabic", size: 24, rightToLeft: true }),
        ]}),
        new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: true, children: [
          new TextRun({ text: "ختم المدرسة", font: "Traditional Arabic", size: 22, rightToLeft: true }),
        ]}),
        new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: true, spacing: { before: 100 }, children: [
          new TextRun({ text: "Form# QF72-3-11 rev.a", font: "Traditional Arabic", size: 16, rightToLeft: false }),
        ]}),
      ],
    }],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `خلاصة_الحسابات_الشهرية_${selectedMonth}_${state.currentYear}.docx`);
}
