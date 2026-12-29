import BackLink from "@/components/shared/BackLink";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMilestoneCoupons, getMilestoneProgress } from "@/services/auth-service";
import Navbar from "@/components/shared/Navbar";
import { useAuth } from "@/context/AuthContext";
import { ChevronLeft } from "lucide-react";

export const Route = createFileRoute("/milestones")({
  component: MilestonesPage,
});

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function MilestonesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.token) {
      navigate({ to: "/login", state: { from: "/milestones" }, replace: true });
    }
  }, [user?.token, navigate]);

  const { data: milestoneCoupons = [], isLoading } = useQuery({
    queryKey: ["milestone-coupons"],
    queryFn: getMilestoneCoupons,
    enabled: !!user?.token,
  });

  // Levels are set by the team, so they are read, never written here.
  const { data: progress, isLoading: levelsLoading, isError } = useQuery({
    queryKey: ["milestone-progress"],
    queryFn: getMilestoneProgress,
    enabled: !!user?.token,
  });

  const awardedByAmount = Object.fromEntries(
    milestoneCoupons.map((m) => [Number(m.milestoneAmount), m])
  );

  const spent = Number(progress?.spent ?? 0);
  const levels = (progress?.levels ?? []).map((l) => ({
    amount: Number(l.amount), label: rupees(l.amount), reward: `${Number(l.discountPct)}% off, up to ${rupees(l.maxCap)}`,
  }));
  // A level that was changed or switched off still shows for someone who earned it.
  const milestones = [...levels, ...milestoneCoupons
    .filter((m) => !levels.some((l) => l.amount === Number(m.milestoneAmount)))
    .map((m) => ({ amount: Number(m.milestoneAmount), label: rupees(m.milestoneAmount), reward: m.discountPct ? `${Number(m.discountPct)}% off, up to ${rupees(m.maxCap)}` : "Reward" }))]
    .sort((a, b) => a.amount - b.amount);
  const earnedCount = milestones.filter((m) => awardedByAmount[m.amount]).length;
  const next = milestones.find((m) => !awardedByAmount[m.amount]);

  return (
    <div className="page-shell bg-page">
      <Navbar />

      <main className="container-premium py-6">
        <div className="mx-auto space-y-5 sm:space-y-6">
          {/* Header */}
          <div className="flex items-center gap-3">
            <BackLink
              to="/profile"
              search={{ view: "account" }}
              aria-label="Back"
              className="size-11 rounded-full flex items-center justify-center bg-white border border-gray-200 shadow-sm hover:bg-gray-50 transition-colors shrink-0"
            >
              <ChevronLeft size={16} className="text-gray-600" />
            </BackLink>
            <div>
              <h1 className="text-lg font-semibold sm:text-2xl">
                Milestones &amp; Rewards
              </h1>
              <p className="text-sm text-muted-foreground">
                Spend more, earn personalised coupons automatically.
              </p>
            </div>
          </div>

          {/* Progress summary */}
          {milestones.length > 0 && <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 p-4 flex items-center gap-4">
            <div className="size-12 rounded-full bg-green-100 flex items-center justify-center text-2xl shrink-0">
              🏆
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-green-800">
                {earnedCount} of {milestones.length} milestones reached
              </p>
              <p className="text-xs text-green-600 mt-0.5">
                {!next
                  ? "You've unlocked all rewards!"
                  : `${rupees(Math.max(0, next.amount - spent))} more in completed orders unlocks ${next.reward}.`}
              </p>
              {next && (
                <div className="mt-2 h-2 rounded-full bg-green-200 overflow-hidden" role="img" aria-label={`${rupees(spent)} of ${rupees(next.amount)}`}>
                  <div className="h-full rounded-full bg-green-600" style={{ width: `${Math.min(100, (spent / next.amount) * 100)}%` }} />
                </div>
              )}
            </div>
          </div>}

          {/* Milestone list */}
          <section className="rounded-xl bg-white shadow-sm overflow-hidden">
            {isLoading || levelsLoading ? (
              <div className="py-10 text-center text-muted-foreground text-sm">
                Loading milestones…
              </div>
            ) : milestones.length === 0 ? (
              <div className="py-10 px-4 text-center text-muted-foreground text-sm">
                {isError ? "Milestones didn't load. Please try again in a few minutes." : "There are no milestone rewards right now."}
              </div>
            ) : (
              <div className="divide-y">
                {milestones.map((m) => {
                  const earned = awardedByAmount[m.amount];
                  return (
                    <div key={m.amount} className="flex items-center gap-4 p-4">
                      <div
                        className={`size-10 rounded-full flex items-center justify-center text-lg font-bold shrink-0 ${
                          earned
                            ? "bg-green-100 text-green-700"
                            : "bg-gray-100 text-gray-400"
                        }`}
                      >
                        {earned ? "✓" : "🎯"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm">
                          Spend {m.label}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {m.reward}
                        </div>
                        {earned && (
                          <div className="mt-1 flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs bg-green-50 border border-green-200 text-green-800 px-2 py-0.5 rounded">
                              {earned.couponCode}
                            </span>
                            {earned.isValid ? (
                              <span className="text-xs text-green-600">
                                Valid until{" "}
                                {new Date(earned.expiresAt).toLocaleDateString(
                                  "en-IN",
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  }
                                )}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Expired / Used
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div
                        className={`text-xs font-medium shrink-0 ${
                          earned ? "text-green-600" : "text-muted-foreground"
                        }`}
                      >
                        {earned ? "Earned 🎉" : "Locked"}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
