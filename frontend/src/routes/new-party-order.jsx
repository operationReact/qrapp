import BackLink from "@/components/shared/BackLink";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import Navbar from "@/components/shared/Navbar";
import { useAuth } from "@/context/AuthContext";
import NewPartyOrder from "@/components/shared/NewPartyOrder";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const Route = createFileRoute("/new-party-order")({
  component: NewPartyOrderPage,
});

function NewPartyOrderPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.token) {
      navigate({ to: "/login", state: { from: "/new-party-order" }, replace: true });
    }
  }, [user?.token, navigate]);

  return (
    <div className="page-shell">
      <Navbar />

      <main className="container-premium mx-auto max-w-2xl px-4 py-4">
        {/* ── Page header ──────────────────────────────────────────────── */}
        <div className="mb-2">
          <BackLink
            to="/party-orders"
            className={buttonVariants({
              variant: "ghost",
              className: "hover:bg-transparent hover:text-primary",
            })}
          >
            <ArrowLeftIcon weight="bold" className="size-4" />
            Back
          </BackLink>
        </div>

        {/* ── Form card ────────────────────────────────────────────────── */}
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="font-semibold">Create Party Order</CardTitle>
            <CardDescription>
              {" "}
              Tell us about your event and preferred menu. We'll get back to you
              with an estimate.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <NewPartyOrder
              onSuccess={() => navigate({ to: "/party-orders", replace: true })}
            />
          </CardContent>
        </Card>
      </main>


    </div>
  );
}
