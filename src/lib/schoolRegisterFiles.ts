import ExcelJS from "exceljs";
import { AlignmentType, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { saveAs } from "file-saver";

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

export async function exportSchoolRegister(title: string, pages: RegisterFilePage[], type: "excel" | "word") {
  const rows = pages.flatMap((page) => (page.movements.length ? page.movements : [null]).map((move) => [
    page.pageNumber, page.itemName, page.unit, move?.date ?? "", move?.reference ?? "", move?.party ?? "",
    move?.direction === "receive" ? move.quantity : "", move?.direction === "issue" ? move.quantity : "",
    move?.balance ?? "", page.actualBalance, page.existing, page.unitPrice,
  ]));
  const data = [headers, ...(rows.length ? rows : Array.from({ length: 20 }, () => headers.map(() => "")))];
  const filename = title.replace(/[<>:"/\\|?*]/g, "_");
  if (type === "excel") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("سجل المواد", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    sheet.addRows(data);
    widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
    sheet.getColumn(5).numFmt = "@";
    sheet.getColumn(12).numFmt = "0.000";
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { wrapText: true, vertical: "middle" };
    sheet.getRow(1).height = 30;
    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), filename + ".xlsx");
    return;
  }
  const doc = new Document({ sections: [{
    properties: { page: { size: { orientation: "landscape" } } },
    children: [
      new Paragraph({ text: title, alignment: AlignmentType.CENTER, bidirectional: true }),
      new Table({
        visuallyRightToLeft: true, width: { size: 100, type: WidthType.PERCENTAGE },
        columnWidths: widths.map((width) => width * 70),
        rows: data.map((row, index) => new TableRow({ tableHeader: index === 0, children: row.map((value) =>
          new TableCell({ children: [new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: String(value), bold: index === 0, size: 18 })] })] })) })),
      }),
    ],
  }] });
  saveAs(await Packer.toBlob(doc), filename + ".docx");
}

export function readSchoolRegisterRows(rows: string[][]): RegisterFilePage[] | undefined {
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
