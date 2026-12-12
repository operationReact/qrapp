import {
  BowlFoodIcon, CalendarCheckIcon, ChartBarIcon, ChartLineUpIcon, CubeIcon,
  ForkKnifeIcon, ImageIcon, LightningIcon, ListPlusIcon, MagicWandIcon,
  QueueIcon, ShieldCheckIcon, SlidersIcon, SparkleIcon, TerminalWindowIcon,
  TicketIcon, TrophyIcon, UsersThreeIcon, UserCircleIcon, ShoppingCartSimpleIcon,
  StorefrontIcon,
  ConfettiIcon,
  WalletIcon,
  BuildingOfficeIcon,
  FileTextIcon,
  ArrowsCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react";
import { ROLE } from "./roles";

export const ADMIN_NAVIGATION = [
  { section: "Dashboard", icon: SlidersIcon, items: [{ to: "/admin", label: "Dashboard", icon: SlidersIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Cost & Expenses", icon: WalletIcon, items: [{ to: "/admin/cost-expenses", label: "Cost & Expenses", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN] }] },
  { section: "Workspace", icon: ShieldCheckIcon, items: [
    { to: "/admin/control-center", label: "Control Center", icon: ShieldCheckIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/gst-sales", label: "GST Filing Centre", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/control-center/invoice-management", label: "Invoice Management", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/control-center/wallet", label: "Wallet Management", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN] },
  ] },
  { section: "Financial Review", icon: WalletIcon, items: [{ to: "/admin/financial-review", label: "Financial Review", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Attendance & Payroll", icon: CalendarCheckIcon, items: [{ to: "/admin/staff-attendance", label: "Attendance & Payroll", icon: CalendarCheckIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Staff Management", icon: UsersThreeIcon, items: [{ to: "/admin/location-staff", label: "Staff Management", icon: UsersThreeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Menu", icon: BowlFoodIcon, items: [
    { to: "/admin/item-recommendations", label: "Add-on Options", icon: ListPlusIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/menu", label: "Menu Items", icon: BowlFoodIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/curated-combos", label: "Combo Deals", icon: BowlFoodIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/mrp-product", label: "MRP Product", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/global-products", label: "Global Products", icon: ShoppingCartSimpleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
  ] },
  { section: "Operations", icon: QueueIcon, items: [
    { to: "/admin/operators", label: "Food Court Operators", icon: StorefrontIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/agreements", label: "Agreement Management", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/my-agreements", label: "My Agreements", icon: FileTextIcon, roles: [ROLE.ADMIN] },
    { to: "/admin/agreement-lifecycle", label: "Agreement Lifecycle", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/vendors", label: "Supplier Management", icon: StorefrontIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/partners", label: "Corporate Partners", icon: BuildingOfficeIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/manual-invoices", label: "Manual Invoices", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/kitchen-queue", label: "Kitchen Queue", icon: QueueIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER, ROLE.KITCHEN_STAFF] },
    { to: "/admin/party-orders", label: "Party Orders", icon: UsersThreeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/hall-of-happiness", label: "Hall of Happiness", icon: ConfettiIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/pre-orders", label: "Pre-Orders", icon: CalendarCheckIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/refunds", label: "Refunds & Cancellations", icon: ArrowsCounterClockwiseIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Offers", icon: TicketIcon, items: [
    { to: "/admin/promotions", label: "Promotions", icon: TicketIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/milestones", label: "Milestones", icon: TrophyIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Ingredient Inventory", icon: CubeIcon, items: [{ to: "/admin/ingredients", label: "Ingredient Inventory", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Stock Management", icon: CubeIcon, items: [{ to: "/admin/stock-management", label: "Stock Management", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] }] },
  { section: "Food Court", icon: BuildingOfficeIcon, items: [
    { to: "/admin/food-court", label: "Food Court", icon: BuildingOfficeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Recommendations & Upselling", icon: SparkleIcon, items: [{ to: "/admin/recommendations", label: "Recommendations & Upselling", icon: SparkleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Growth Tools", icon: LightningIcon, items: [
    { to: "/admin/combo-campaigns", label: "BYOC Campaigns", icon: SparkleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/home-content", label: "Customer Home Content", icon: ImageIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Operating expenses", icon: WalletIcon, items: [{ to: "/admin/location-expenses", label: "Operating expenses", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] }] },
  { section: "Analytics", icon: ChartLineUpIcon, items: [
    { to: "/admin/analytics", label: "Overview", icon: ChartLineUpIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/sales", label: "Sales", icon: ChartBarIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/orders", label: "Orders", icon: ShoppingCartSimpleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/menu", label: "Menu", icon: ForkKnifeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/users", label: "Users", icon: UserCircleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "System", icon: SlidersIcon, items: [
    { to: "/admin/global-controls", label: "Settings", icon: SlidersIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/ops-center", label: "Operations Center", icon: TerminalWindowIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/background-tasks", label: "Background Tasks", icon: ClockCounterClockwiseIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
];

// Keep existing bookmarked management screens within their new workspace.
export const recommendationWorkspacePath = pathname => /^\/admin\/(classification|cart-rules|auto-suggestions)(?:\/|$)/.test(pathname) ? "/admin/recommendations" : pathname;
