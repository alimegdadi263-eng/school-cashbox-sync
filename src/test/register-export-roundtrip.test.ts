import { describe, expect, it, vi } from "vitest";
import { readSchoolRegisterRows, exportSchoolRegister } from "@/lib/schoolRegisterFiles";
import { exportMonthlySummaryExcel } from "@/lib/exportMonthlySummaryExcel";
import { generateMonthlySummaryDocx } from "@/lib/generateMonthlySummaryDocx";
import type { FinanceState } from "@/types/finance";
import ExcelJS from "exceljs";
import PizZip from "pizzip";
import { saveAs } from "file-saver";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

function read(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}
function wordRows(buffer: ArrayBuffer): string[][] {
  const xml = new PizZip(buffer).file("word/document.xml")!.asText();
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  return [...doc.getElementsByTagNameNS(ns, "tr")].map((tr) => [...tr.getElementsByTagNameNS(ns, "tc")]
    .map((tc) => [...tc.getElementsByTagNameNS(ns, "t")].map((entry) => entry.textContent).join("")));
}
async function excelWorkbook(blob: Blob) {
  const book = new ExcelJS.Workbook();
  const buffer = await read(blob);
  await book.xlsx.load(buffer);
  return book;
}

describe("exports", () => {
  it("preserves page numbers, documents, parties and movements through Excel and Word", async () => {
    const pages = [{
      pageNumber: 17, itemName: "كرسي & طاولة", unit: "قطعة", actualBalance: 5, existing: 4, unitPrice: 2.037,
      movements: [
        { id: "1", date: "2026-12-01", reference: "001", party: "الوزارة", direction: "receive" as const, quantity: 7, balance: 7 },
        { id: "2", date: "2026-12-02", reference: "002", party: "المدرسة", direction: "issue" as const, quantity: 2, balance: 5 },
      ],
    }];
    const emptyPage = { ...pages[0], pageNumber: 23, itemName: "طاولة", movements: [] };
    for (const type of ["excel", "word"] as const) {
      await exportSchoolRegister("سجل تجريبي", [emptyPage, ...pages], type);
      const blob = vi.mocked(saveAs).mock.lastCall![0] as Blob;
      const rows: string[][] = [];
      if (type === "excel") {
        const workbook = await excelWorkbook(blob);
        expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["صفحة 17", "صفحة 23"]);
        for (const sheet of workbook.worksheets) sheet.eachRow((row) => rows.push(Array.from({ length: 12 }, (_, i) => row.getCell(i + 1).text)));
      } else {
        const buffer = await read(blob);
        rows.push(...wordRows(buffer));
        const xml = new PizZip(buffer).file("word/document.xml")!.asText();
        expect(xml).toContain("<w:pageBreakBefore");
        expect(xml).toContain("<w:tblHeader");
      }
      expect(readSchoolRegisterRows(rows)).toEqual([{ ...pages[0], movements: pages[0].movements.map((move) => ({...move, id: expect.any(String)})) }, emptyPage]);
    }
  });

  it("writes 037 fils in Word and keeps the Excel fils cell numeric with the 000 format", async () => {
    const state = { currentMonth: "ديسمبر", currentYear: "2026", schoolName: "مدرسة",
      openingBalances: [{ column: "cashBox", debit: 5.037, credit: 0 }], transactions: [] } as FinanceState;
    let excel: Blob | undefined;
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: (blob: Blob) => { excel = blob; return "blob:test"; }, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      await exportMonthlySummaryExcel(state, 11);
      const sheet = (await excelWorkbook(excel!)).worksheets[0];
      const cashRow = sheet.getRows(1, sheet.rowCount)!.find((row) => row.getCell(1).text === "الصندوق")!;
      expect([cashRow.getCell(2).value, cashRow.getCell(2).numFmt, cashRow.getCell(3).value]).toEqual([37, "000", 5]);
      await generateMonthlySummaryDocx(state, 11);
      const rows = wordRows(await read(vi.mocked(saveAs).mock.lastCall![0] as Blob));
      expect(rows.find((row) => row[0] === "الصندوق")?.slice(0, 3)).toEqual(["الصندوق", "037", "5"]);
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
