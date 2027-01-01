import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function StatisticsChart({ title, rows, unit }: {
  title: string;
  rows: { name: string; value: number }[];
  unit: string;
}) {
  return <figure dir="rtl" className="space-y-3 rounded-xl border border-[#cfdfd2] bg-white p-4">
    <figcaption className="text-lg font-bold text-[#173e31]">{title}</figcaption>
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد بيانات للعرض.</p> :
      <div dir="ltr" className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 20, right: 20, left: 5, bottom: 45 }} accessibilityLayer>
            <CartesianGrid stroke="#dce8e0" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" interval={0} angle={-20} textAnchor="end" height={65} tick={{ fontSize: 11, fill: "#173e31" }} />
            <YAxis allowDecimals={false} width={50} tick={{ fill: "#173e31" }} />
            <Tooltip formatter={(value) => [value, unit]} />
            <Bar dataKey="value" name={unit} fill="#24654f" radius={[5, 5, 0, 0]} maxBarSize={70} />
          </BarChart>
        </ResponsiveContainer>
      </div>}
    <details className="text-sm">
      <summary className="cursor-pointer font-medium text-[#173e31]">عرض القيم</summary>
      <ul className="mt-2 space-y-1">{rows.map(({ name, value }) =>
        <li key={name} className="flex justify-between gap-3"><span>{name}</span><span>{value} {unit}</span></li>)}</ul>
    </details>
  </figure>;
}
