import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import "@/styles/menu-tool-page.css";

/*
 * Lets an admin tool built as a dialog or sheet also render as a full page in the
 * Menu management section, without duplicating its logic. Pick once per render:
 *   const S = asPage ? PAGE_SURFACE : DIALOG_SURFACE;
 * Page mode ignores open/onOpenChange and the overlay classes.
 */
const PageRoot = ({ children }) => <>{children}</>;
const PageContent = ({ pageClass = "", children }) => <section className={`bb-tool-page ${pageClass}`}>{children}</section>;
const PageHeader = ({ className = "", children }) => <header className={`bb-tool-page-header ${className}`}>{children}</header>;
const PageTitle = ({ className = "", children }) => <h1 className={`bb-tool-page-title ${className}`}>{children}</h1>;
const PageDescription = ({ className = "", children }) => <p className={`bb-tool-page-description ${className}`}>{children}</p>;

export const PAGE_SURFACE = { Root: PageRoot, Content: PageContent, Header: PageHeader, Title: PageTitle, Description: PageDescription };
export const DIALOG_SURFACE = { Root: Dialog, Content: DialogContent, Header: DialogHeader, Title: DialogTitle, Description: DialogDescription };
export const SHEET_SURFACE = { Root: Sheet, Content: SheetContent, Header: SheetHeader, Title: SheetTitle, Description: PageDescription };
