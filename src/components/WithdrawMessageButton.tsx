import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export default function WithdrawMessageButton({ id, circular = false, onWithdrawn }: {
  id: string; circular?: boolean; onWithdrawn: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = circular ? "التعميم" : "الرسالة";
  async function withdraw() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await supabase.rpc(circular ? "withdraw_education_circular" : "withdraw_inventory_message", { p_id: id });
      if (error) throw error;
      setConfirming(false);
      onWithdrawn();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  if (!confirming) return <Button type="button" variant="outline" size="sm" className="text-destructive"
    onClick={() => setConfirming(true)}>حذف {label}</Button>;
  return <div className="space-y-2 rounded border border-destructive/30 p-2 text-sm">
    <p>{circular ? "سيختفي التعميم من وارد جميع المدارس المستلمة." : "ستختفي الرسالة من سجل المراسلات لدى الطرفين."}</p>
    <div className="flex gap-2">
      <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void withdraw()}>تأكيد الحذف</Button>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setConfirming(false); setFailed(false); }}>إلغاء</Button>
    </div>
    {failed && <p role="alert">تعذر حذف {label}. حدّث الصفحة وحاول مرة ثانية.</p>}
  </div>;
}
