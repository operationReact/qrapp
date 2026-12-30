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
  FolderLockIcon,
  ArrowsCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  EyeSlashIcon,
  TagIcon,
  MicrosoftExcelLogoIcon,
  TrashIcon,
  SealCheckIcon,
  GiftIcon,
  ChatsCircleIcon,
} from "@phosphor-icons/react";
import { ROLE } from "./roles.js";

export const ADMIN_NAVIGATION = [
  { section: "Dashboard", icon: SlidersIcon, items: [
    { to: "/admin", label: "Dashboard", icon: SlidersIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Orders & service", icon: QueueIcon, items: [
    { to: "/admin/kitchen-queue", label: "Kitchen Queue", icon: QueueIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER, ROLE.KITCHEN_STAFF] },
    { to: "/admin/help-desk", label: "Help Desk", icon: ChatsCircleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/pre-orders", label: "Pre-Orders", icon: CalendarCheckIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/party-orders", label: "Party Orders", icon: UsersThreeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/refunds", label: "Refunds & Cancellations", icon: ArrowsCounterClockwiseIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/hall-of-happiness", label: "Wall of Happiness", icon: ConfettiIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/wall-results", label: "Wall Results", icon: ConfettiIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/party-menus", label: "Party Menus & Prices", icon: BowlFoodIcon, roles: [ROLE.SUPER_ADMIN] },
  ] },
  { section: "Menu management", icon: BowlFoodIcon, items: [
    { to: "/admin/menu", label: "Menu Items", icon: BowlFoodIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/exclusive-menu", label: "Bro & Bro Exclusive Menu", icon: GiftIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/extra-income", operators: "only", label: "Bro & Bro Exclusive Menu", icon: GiftIcon, roles: [ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/menu-categories", label: "Category Management", icon: TagIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/menu-bulk-upload", label: "Bulk Menu Upload", icon: MicrosoftExcelLogoIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/menu-reviews", label: "Menu Price Review", icon: SealCheckIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/menu-image-studio", label: "Menu Image Studio", icon: SparkleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/menu-trash", label: "Menu Trash", icon: TrashIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/item-recommendations", label: "Add-on Options", icon: ListPlusIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/curated-combos", label: "Combo Deals", icon: BowlFoodIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/mrp-product", operators: "never", label: "MRP Product", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/mrp-categories", operators: "never", label: "MRP Categories", icon: TagIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
    { to: "/admin/global-products", operators: "never", label: "Global Products", icon: ShoppingCartSimpleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
  ] },
  { section: "Inventory", icon: CubeIcon, items: [
    { to: "/admin/ingredients", label: "Ingredient Inventory", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/stock-management", label: "Stock Management", icon: CubeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER] },
  ] },
  { section: "People & payroll", icon: UsersThreeIcon, items: [
    { to: "/admin/staff-attendance", label: "Attendance & Payroll", icon: CalendarCheckIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/location-staff", label: "Staff Management", icon: UsersThreeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Finance", icon: WalletIcon, items: [
    { to: "/admin/earnings", label: "Revenue & Profit", icon: ChartLineUpIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/settlements", label: "Settlements", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/financial-review", operators: "never", label: "Financial Review", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/location-expenses", label: "Bills & Expenses", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/cost-expenses", label: "Cost & Expenses", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/manual-invoices", label: "Manual Invoices", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/gst-sales", label: "GST Filing Centre", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/control-center/invoice-management", label: "Invoice Management", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/control-center/wallet", label: "Wallet Management", icon: WalletIcon, roles: [ROLE.SUPER_ADMIN] },
  ] },
  { section: "Business operations", icon: BuildingOfficeIcon, items: [
    { to: "/admin/food-court", label: "Food Court", icon: BuildingOfficeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/operators", label: "Food Court Operators", icon: StorefrontIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/agreements", label: "Agreement Management", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/company-documents", label: "Company Documents", icon: FolderLockIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/letterhead", label: "Company Letterhead", icon: FileTextIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/my-agreements", label: "My Agreements", icon: FileTextIcon, roles: [ROLE.ADMIN] },
    { to: "/admin/vendors", label: "Supplier Management", icon: StorefrontIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/partners", label: "Corporate Partners", icon: BuildingOfficeIcon, roles: [ROLE.SUPER_ADMIN] },
  ] },
  { section: "Marketing & growth", icon: TicketIcon, items: [
    { to: "/admin/promotions", operators: "never", label: "Promotions", icon: TicketIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/milestones", operators: "never", label: "Milestones", icon: TrophyIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/recommendations", operators: "never", label: "Recommendations & Upselling", icon: SparkleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/combo-campaigns", operators: "never", label: "BYOC Campaigns", icon: SparkleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/home-content", operators: "never", label: "Customer Home Content", icon: ImageIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Reports", icon: ChartLineUpIcon, items: [
    { to: "/admin/analytics", label: "Overview", icon: ChartLineUpIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/sales", label: "Sales", icon: ChartBarIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/orders", label: "Orders", icon: ShoppingCartSimpleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/menu", label: "Menu", icon: ForkKnifeIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/analytics/users", label: "Users", icon: UserCircleIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
  ] },
  { section: "Administration", icon: ShieldCheckIcon, items: [
    { to: "/admin/control-center", label: "Control Center", icon: ShieldCheckIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/global-controls", label: "Settings", icon: SlidersIcon, roles: [ROLE.SUPER_ADMIN] },
    { to: "/admin/ops-center", operators: "never", label: "Operations Center", icon: TerminalWindowIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/background-tasks", operators: "never", label: "Background Tasks", icon: ClockCounterClockwiseIcon, roles: [ROLE.SUPER_ADMIN, ROLE.ADMIN] },
    { to: "/admin/menu-visibility", label: "Menu Visibility", icon: EyeSlashIcon, roles: [ROLE.SUPER_ADMIN] },
  ] },
];
// Keep existing bookmarked management screens within their new workspace.
export const recommendationWorkspacePath = pathname => /^\/admin\/(classification|cart-rules|auto-suggestions)(?:\/|$)/.test(pathname) ? "/admin/recommendations" : pathname;

export const MENU_VISIBILITY_PATH = "/admin/menu-visibility";
export const EMPTY_NAVIGATION_VISIBILITY = Object.freeze({ hiddenSections: [], hiddenPages: [] });

/** For everyone but super admins. An operator doesn't see what only Bro & Bro decides (`operators: "never"`), and only an operator sees `operators: "only"`. */
export function applyOperatorNavigation(groups, operatorView) {
  const shown = item => item.operators === undefined || item.operators === (operatorView ? "only" : "never");
  return groups.map(group => ({ ...group, items: group.items.filter(shown) })).filter(group => group.items.length);
}
/** For a super admin: everything but the pages made for an operator, who sees our side of them differently. */
export const withoutOperatorPages = groups => groups.map(group => ({ ...group, items: group.items.filter(item => item.operators !== "only") })).filter(group => group.items.length);
/** Is this address one of the pages an operator doesn't have? */
export const hiddenFromOperator = pathname => ADMIN_NAVIGATION.some(group => group.items.some(item => item.operators === "never" && (pathname === item.to || pathname.startsWith(`${item.to}/`))));

/** Removes sections and pages a Super Admin has hidden. Navigation only: access rules are unchanged. */
export function applyNavigationVisibility(groups, visibility) {
  // The Super Admin's own control page can never be hidden from the menu.
  const sections = new Set(visibility?.hiddenSections || []);
  const pages = new Set(visibility?.hiddenPages || []);
  return groups
    .map(group => sections.has(group.section) ? { ...group, items: group.items.filter(item => item.to === MENU_VISIBILITY_PATH) } : group)
    .map(group => ({ ...group, items: group.items.filter(item => item.to === MENU_VISIBILITY_PATH || !pages.has(item.to)) }))
    .filter(group => group.items.length);
}

/** Adds the name to the list, or removes it if it is already there. */
export function toggleHidden(visibility, key, value) {
  const current = visibility?.[key] || [];
  const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
  return { ...EMPTY_NAVIGATION_VISIBILITY, ...visibility, [key]: next };
}
