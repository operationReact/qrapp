import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { hasRole, ROLE } from "@/lib/roles";

/** Is this person running the chosen food court for Bro & Bro? They are an ordinary admin; the server says what the location is. */
export function useOperatorView() {
  const { user } = useAuth(), { activeLocationId } = useActiveLocation();
  const admin = !hasRole(user, ROLE.SUPER_ADMIN) && !user?.isSuperUser && hasRole(user, [ROLE.ADMIN, ROLE.MANAGER], activeLocationId);
  return useItemPricing(admin ? activeLocationId : null).operatorView;
}
