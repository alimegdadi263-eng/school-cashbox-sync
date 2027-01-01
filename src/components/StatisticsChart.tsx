export default function StatisticsChart({ title, rows, unit }: {
  title: string;
  rows: { name: string; value: number }[];
  unit: string;
}) {
  const maximum = Math.max(1, ...rows.map((row) => row.value));
  return <figure dir="rtl" className="space-y-3 rounded-xl border border-[#cfdfd2] bg-[#f5f8f5] p-4">
    <figcaption className="font-bold text-[#173e31]">{title}</figcaption>
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد بيانات للعرض.</p> :
      rows.map(({ name, value }) => <div key={name} className="space-y-1">
        <div className="flex justify-between gap-3 text-sm">
          <span>{name}</span><span className="font-semibold tabular-nums">{value} {unit}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-[#dce8e0]" aria-hidden="true">
          <div className="h-full rounded-full bg-[#24654f]" style={{ width: (value / maximum * 100) + "%" }} />
        </div>
      </div>)}
  </figure>;
}
