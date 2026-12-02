import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export function useSchoolIdentity() {
  const { user, isAdmin, loading, schoolName } = useAuth();
  const query = useQuery({
    queryKey: ["school-identity", user?.id],
    enabled: !!user && !isAdmin && !loading,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_school_identity");
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
  if (isAdmin || !user || loading) return null;
  const name = query.data?.school_name || schoolName;
  return name ? { name, principal: query.data?.principal_name ?? null } : null;
}
