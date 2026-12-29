import { useAuth } from "@/context/AuthContext";
import { hasRole, ROLE } from "@/lib/roles";

/** Selling prices, and the charges behind them, are only for a super admin. The server holds everyone else to the same rule. */
export function useSeesPrices() {
  const { user } = useAuth();
  return Boolean(user?.isSuperUser) || hasRole(user, ROLE.SUPER_ADMIN);
}
