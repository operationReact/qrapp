import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main className="mx-auto grid w-full max-w-md justify-items-center gap-3 px-6 py-16 text-center">
      <h1 className="text-xl font-bold">We couldn&apos;t find this page</h1>
      <p className="text-sm text-muted-foreground">It may have moved, or the link may be wrong.</p>
      <Link to="/" className={buttonVariants({ size: "lg" })}>Go to the menu</Link>
    </main>
  );
}
