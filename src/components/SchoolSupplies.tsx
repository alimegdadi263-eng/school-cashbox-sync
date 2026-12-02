import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Delivery = Database["public"]["Functions"]["list_school_deliveries"]["Returns"][number];
type Comparison = Database["public"]["Functions"]["compare_school_supplies"]["Returns"][number];

export default function SchoolSupplies({ school, compare }: { school: string; compare: boolean }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ deliveries: Delivery[]; comparison: Comparison[] }>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [olderBusy, setOlderBusy] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(false);
    setData(undefined);
    void Promise.all([
      supabase.rpc("list_school_deliveries", { p_school: school }),
      compare ? supabase.rpc("compare_school_supplies", { p_school: school }) : null,
    ]).then(([deliveries, comparison]) => {
      if (!active) return;
      if (deliveries.error || comparison?.error) setError(true);
      else {
        setData({ deliveries: deliveries.data, comparison: comparison?.data ?? [] });
        setMore(deliveries.data.length === 50);
      }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [open, school, compare, revision]);

  async function loadOlder() {
    if (!data?.deliveries.length || olderBusy) return;
    const { deliveries } = data;
    setOlderBusy(true);
    setError(false);
    try {
      const result = await supabase.rpc("list_school_deliveries", { p_school: school, p_before: deliveries[deliveries.length - 1].recorded_at });
      if (result.error) throw result.error;
      setData({ ...data, deliveries: [...deliveries, ...result.data] });
      setMore(result.data.length === 50);
    } catch {
      setError(true);
    } finally {
      setOlderBusy(false);
    }
  }

  return <details className="space-y-3 rounded-xl border bg-white p-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{compare ? "مطابقة صرف المديرية مع تقرير المدرسة" : "حركات المواد بين المدرسة والمديرية"}</summary>
    {open && <>
      {error && <div role="alert">تعذر تحميل بيانات الصرف. <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}>إعادة المحاولة</Button></div>}
      {!data && !error && <p role="status">جارٍ التحميل…</p>}
      {data && <>
        {compare && <>
          <p className="text-sm text-muted-foreground">تعرض المقارنة صافي الصرف بعد خصم المرتجعات حتى آخر تقرير وجرد الموجود الفعلي عند تطابق اسم المادة. راجع الوحدة ومصدر الأصناف قبل اعتماد أي فرق.</p>
          {data.comparison.length ? <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
            <thead><tr>{["المادة", "وحدة الصرف", "صافي الصرف", "الموجود حسب التقرير", "حالة المطابقة"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{data.comparison.map((row) => <tr key={JSON.stringify([row.name, row.unit])}><td>{row.name}</td><td>{row.unit}</td>
              <td>{row.issued}</td><td>{row.reported ?? "—"}</td><td>{row.item_names_found === 0 ? "الاسم غير موجود في التقرير" :
                row.item_names_found > 1 ? "أكثر من بند بالاسم نفسه" :
                row.issued === row.reported ? "العدد متساوٍ" : "فرق يحتاج مراجعة"}</td></tr>)}</tbody>
          </table></div> : <p className="text-sm">لا توجد حركات صرف قابلة للمقارنة مع آخر تقرير.</p>}
          <h3 className="font-semibold">سجل الصرف والمرتجعات لهذه المدرسة</h3>
        </>}
        {data.deliveries.length ? <div className="overflow-x-auto"><table className="stock-register-table w-full text-sm">
          <thead><tr>{["التاريخ", "الحركة", "المادة", "الوحدة", "الكمية", "رقم المستند"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.deliveries.map((row) => <tr key={row.id}><td>{row.posted_on}</td><td>{row.direction === "receive" ? "مرتجع للمديرية" : "صرف للمدرسة"}</td><td>{row.name}</td><td>{row.unit}</td><td>{row.quantity}</td><td>{row.reference}</td></tr>)}</tbody>
        </table></div> : <p className="text-sm">لا توجد حركات مواد مسجّلة لهذه المدرسة.</p>}
        {more && <Button variant="outline" type="button" disabled={olderBusy} onClick={() => void loadOlder()}>عرض حركات أقدم</Button>}
      </>}
    </>}
  </details>;
}
