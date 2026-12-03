import ExcelJS from "exceljs";
import { AlignmentType, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, TableLayoutType, PageOrientation, ShadingType } from "docx";
import { saveAs } from "file-saver";
import { officialLogoParagraph } from "@/lib/officialBranding";

export type SchoolStockMovement = {
  id: string;
  date: string;
  reference: string;
  party: string;
  direction: "receive" | "issue";
  quantity: number;
  balance: number;
};

export type RegisterFilePage = {
  pageNumber: number;
  itemName: string;
  unit: string;
  actualBalance: number;
  existing: number;
  unitPrice: number;
  movements: SchoolStockMovement[];
};

const headers = ["رقم الصفحة", "اسم المادة", "الوحدة", "التاريخ", "رقم المستند", "الجهة المسلّمة أو المستلمة",
  "مستلم", "مصروف", "الرصيد بعد الحركة", "الرصيد الحالي", "الموجود", "السعر الإفرادي"];
const widths = [10, 25, 10, 13, 13, 22, 10, 10, 13, 12, 10, 13];

const ministry = "وزارة التربية والتعليم وتنمية الموارد البشرية";
const pageHeaders = ["رقم الصفحة", "اسم المادة", "الوحدة", "الرصيد الحالي", "الموجود", "السعر الإفرادي"];
const movementHeaders = ["التاريخ", "رقم المستند", "الجهة المسلّمة أو المستلمة", "مستلم", "مصروف", "الرصيد بعد الحركة"];
const movementWidths = [16, 18, 35, 13, 13, 15];
const noMovements = "لا توجد حركات مسجّلة لهذه الصفحة";
const colors = { ink: "17382F", green: "235447", pale: "EDF5F1", line: "C4D6CE", white: "FFFFFF" };

type RegisterDetails = { school: string; directorate: string; register: string };
type CellValue = string | number;

function pageValues(page: RegisterFilePage): CellValue[] {
  return [page.pageNumber, page.itemName, page.unit, page.actualBalance, page.existing, page.unitPrice];
}

function movementValues(move: SchoolStockMovement): CellValue[] {
  return [move.date, move.reference, move.party, move.direction === "receive" ? move.quantity : "",
    move.direction === "issue" ? move.quantity : "", move.balance];
}

export async function exportSchoolRegister(title: string, pages: RegisterFilePage[], type: "excel" | "word", details?: RegisterDetails) {
  const sorted = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const heading = details ? "سجل " + details.register : title;
  const organization = [details?.directorate, details?.school].filter(Boolean).join("  ·  ");
  const filename = title.replace(/[<>:"/\\|?*]/g, "_");

  if (type === "excel") {
    const workbook = new ExcelJS.Workbook();
    const addSheet = (name: string, columns: number[]) => {
      const sheet = workbook.addWorksheet(name, {
        views: [{ rightToLeft: true, showGridLines: false }],
        pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
          horizontalCentered: true, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
      });
      columns.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
      const band = (value: string, style: "title" | "plain" = "plain") => {
        const row = sheet.addRow([value]);
        sheet.mergeCells(row.number, 1, row.number, columns.length);
        const cell = row.getCell(1);
        row.height = style === "title" ? 34 : 23;
        cell.font = { name: "Arial", bold: true, size: style === "title" ? 17 : 11,
          color: { argb: "FF" + (style === "title" ? colors.white : colors.ink) } };
        if (style === "title") cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + colors.green } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      };
      const tableRow = (values: CellValue[], kind: "header" | "body", stripe = false) => {
        const row = sheet.addRow(values);
        row.height = 31;
        row.eachCell({ includeEmpty: true }, (cell) => {
          const edge = { style: "thin" as const, color: { argb: "FF" + colors.line } };
          cell.border = { top: edge, bottom: edge, left: edge, right: edge };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: {
            argb: "FF" + (kind === "header" ? colors.green : stripe ? colors.pale : colors.white),
          } };
          cell.font = { name: "Arial", size: 11, bold: kind === "header",
            color: { argb: "FF" + (kind === "header" ? colors.white : colors.ink) } };
          cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        });
        return row;
      };
      band(ministry);
      if (organization) band(organization);
      band(heading, "title");
      sheet.addRow([]);
      return { sheet, band, tableRow };
    };

    if (!sorted.length) {
      const { sheet, tableRow } = addSheet("نموذج السجل", widths);
      const header = tableRow(headers, "header");
      sheet.views = [{ rightToLeft: true, showGridLines: false, state: "frozen", ySplit: header.number }];
      sheet.getColumn(5).numFmt = "@";
      sheet.getColumn(12).numFmt = "0.000";
      for (let i = 0; i < 20; i++) tableRow(headers.map(() => ""), "body", i % 2 === 0);
    }

    for (const [index, page] of sorted.entries()) {
      const name = "صفحة " + page.pageNumber;
      const { sheet, band, tableRow } = addSheet(workbook.getWorksheet(name) ? name + " (" + (index + 1) + ")" : name, movementWidths);
      tableRow(pageHeaders, "header");
      tableRow(pageValues(page), "body").getCell(6).numFmt = "0.000";
      sheet.addRow([]);
      band("حركات الإدخال والإخراج");
      const movementHeader = tableRow(movementHeaders, "header");
      sheet.views = [{ rightToLeft: true, showGridLines: false, state: "frozen", ySplit: movementHeader.number }];
      sheet.pageSetup.printTitlesRow = "1:" + movementHeader.number;
      if (!page.movements.length) band(noMovements);
      page.movements.forEach((move, moveIndex) => {
        const row = tableRow(movementValues(move), "body", moveIndex % 2 === 0);
        row.getCell(2).numFmt = "@";

      });
    }
    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename + ".xlsx");
    return;
  }

  const paragraph = (text: string, size: number, options: { before?: number; pageBreakBefore?: boolean } = {}) => new Paragraph({
    alignment: AlignmentType.CENTER, bidirectional: true, pageBreakBefore: options.pageBreakBefore,
    keepNext: true, spacing: { before: options.before ?? 0, after: 95 },
    children: [new TextRun({ text, bold: true, font: "Arial", size, color: colors.ink })],
  });
  const table = (data: CellValue[][], columns: number[]) => {
    const grid = columns.map((width) => Math.round(width / columns.reduce((sum, value) => sum + value, 0) * 14700));
    return new Table({
      visuallyRightToLeft: true, layout: TableLayoutType.FIXED, columnWidths: grid,
      width: { size: 100, type: WidthType.PERCENTAGE },
      margins: { top: 100, bottom: 100, left: 85, right: 85 },
      rows: data.map((row, index) => new TableRow({ tableHeader: index === 0, cantSplit: true, children: row.map((value, col) =>
        new TableCell({
          width: { size: grid[col], type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, fill: index === 0 ? colors.green : index % 2 ? colors.pale : colors.white },
          children: [new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: String(value), font: "Arial", bold: index === 0,
              size: 19, color: index === 0 ? colors.white : colors.ink })] })],
        })) })),
    });
  };
  const pageHeading = (startNewPage = false) => [
    paragraph(ministry, 24, { pageBreakBefore: startNewPage }),
    ...(organization ? [paragraph(organization, 22)] : []),
    paragraph(heading, 31),
  ];
  const doc = new Document({ sections: [{
    properties: { page: { size: { orientation: PageOrientation.LANDSCAPE, width: 11907, height: 16839 },
      margin: { top: 850, bottom: 850, left: 950, right: 950 } } },
    children: sorted.length ? sorted.flatMap((page, index) => [
      ...pageHeading(index > 0),
      table([pageHeaders, pageValues(page)], movementWidths),
      paragraph("حركات الإدخال والإخراج", 23, { before: 210 }),
      table([movementHeaders, ...page.movements.map(movementValues)], movementWidths),
      ...(page.movements.length ? [] : [paragraph(noMovements, 20, { before: 100 })]),
    ]) : [
      officialLogoParagraph(45),
      ...pageHeading(),
      table([headers, ...Array.from({ length: 14 }, () => headers.map(() => ""))], widths),
    ],
  }] });
  saveAs(await Packer.toBlob(doc), filename + ".docx");
}

export function isFormattedRegister(rows: string[][]) {
  return rows.some((row) => pageHeaders.every((name, index) => row[index] === name));
}

function flattenRegisterPages(rows: string[][]): string[][] {
  const flattened: string[][] = [headers];
  let page: string[] | undefined;
  let hasMovements = false;
  let readingMovements = false;
  const addPageWithoutMovements = () => {
    if (page && !hasMovements) flattened.push([...page.slice(0, 3), "", "", "", "", "", "", ...page.slice(3)]);
  };
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (pageHeaders.every((name, column) => row[column] === name)) {
      addPageWithoutMovements();
      page = pageHeaders.map((_, column) => rows[index + 1]?.[column] ?? "");
      index++;
      hasMovements = false;
      readingMovements = false;
    } else if (page && movementHeaders.every((name, column) => row[column] === name)) {
      readingMovements = true;
    } else if (page && readingMovements && row.slice(0, 6).some((cell) => cell.trim())) {
      if (!row[0] || row[0] === ministry || row[0] === noMovements || !row.slice(1, 6).some((cell) => cell.trim())) {
        readingMovements = false;
        continue;
      }
      flattened.push([...page.slice(0, 3), ...movementHeaders.map((_, column) => row[column] ?? ""), ...page.slice(3)]);
      hasMovements = true;
    }
  }
  addPageWithoutMovements();
  return flattened;
}

export function readSchoolRegisterRows(rows: string[][]): RegisterFilePage[] | undefined {
  if (isFormattedRegister(rows)) rows = flattenRegisterPages(rows);
  const header = rows.findIndex((row) => headers.every((name, index) => row[index] === name));
  if (header < 0) return;
  const pages = new Map<number, RegisterFilePage>();
  const numeric = (value: string) => Number(value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15)).replace("٫", "."));
  rows.slice(header + 1).forEach((row, index) => {
    const [number, itemName, unit, date, reference, party, received, issued, rowBalance, current, counted, price] =
      headers.map((_, column) => row[column]?.trim() ?? "");
    if (!row.some((cell) => cell.trim())) return;
    const invalid = () => { throw new Error("راجع البيانات في الصف " + (header + index + 2)); };
    const pageNumber = numeric(number);
    const quantities = [received, issued, rowBalance, current, counted, price].map(numeric);
    const [inQty, outQty, balance, actualBalance, existing, unitPrice] = quantities;
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 1_000_000_000 || !itemName ||
      itemName.length > 250 || unit.length > 60 || quantities.some((value) => !Number.isFinite(value) || value < 0 || value > 1_000_000_000)) invalid();
    const page = pages.get(pageNumber) ?? { pageNumber, itemName, unit, actualBalance, existing, unitPrice, movements: [] };
    if (page.itemName !== itemName || page.unit !== unit || page.actualBalance !== actualBalance ||
      page.existing !== existing || page.unitPrice !== unitPrice) invalid();
    if (date || reference || party || received || issued || rowBalance) {
      const dateValue = new Date(date + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+dateValue) ||
        dateValue.toISOString().slice(0, 10) !== date || !reference || reference.length > 150 ||
        !party || party.length > 250 || (inQty > 0) === (outQty > 0) || !rowBalance) invalid();
      page.movements.push({ id: crypto.randomUUID(), date, reference, party,
        direction: inQty > 0 ? "receive" : "issue", quantity: inQty || outQty, balance });
    }
    pages.set(pageNumber, page);
  });
  return [...pages.values()];
}
