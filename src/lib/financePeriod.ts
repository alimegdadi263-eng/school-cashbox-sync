export const financeMonths = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول",
];

const alternateMonths = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export function getFinancePeriod(month: string, year: string) {
  const index = financeMonths.includes(month) ? financeMonths.indexOf(month) : alternateMonths.indexOf(month);
  if (index < 0 || !/^\d{4}$/.test(year)) return "";
  return year + "-" + String(index + 1).padStart(2, "0");
}

export function getFinanceMonthNames(period: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return [];
  const index = Number(period.slice(5)) - 1;
  return [financeMonths[index], alternateMonths[index]];
}

export function shiftFinancePeriod(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
