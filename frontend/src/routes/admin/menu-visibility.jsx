import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { ROLE } from "@/lib/roles";
import { ADMIN_NAVIGATION, EMPTY_NAVIGATION_VISIBILITY, toggleHidden } from "@/lib/adminNavigation";
import { NAVIGATION_VISIBILITY_KEY, getNavigationVisibility, updateNavigationVisibility } from "@/services/navigation-visibility-service";
import "@/styles/menu-visibility.css";

export const Route = createFileRoute("/admin/menu-visibility")({
  component: () => <RoleGuard roles={ROLE.SUPER_ADMIN}><MenuVisibilityPage /></RoleGuard>,
});

function MenuVisibilityPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: NAVIGATION_VISIBILITY_KEY, queryFn: getNavigationVisibility });
  const visibility = query.data || EMPTY_NAVIGATION_VISIBILITY;
  const save = useMutation({
    mutationFn: updateNavigationVisibility,
    onMutate: async next => {
      await queryClient.cancelQueries({ queryKey: NAVIGATION_VISIBILITY_KEY });
      const previous = queryClient.getQueryData(NAVIGATION_VISIBILITY_KEY);
      queryClient.setQueryData(NAVIGATION_VISIBILITY_KEY, next);
      return { previous };
    },
    onError: (err, _next, context) => {
      queryClient.setQueryData(NAVIGATION_VISIBILITY_KEY, context?.previous);
      toast.error(err?.response?.data?.message || "Couldn't save. Please try again.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: NAVIGATION_VISIBILITY_KEY }),
  });
  const hiddenSections = new Set(visibility.hiddenSections || []);
  const hiddenPages = new Set(visibility.hiddenPages || []);
  const hiddenCount = hiddenSections.size + hiddenPages.size;
  const busy = query.isLoading || query.isError;

  return (
    <main className="bb-menu-visibility" data-testid="menu-visibility-page">
      <header className="bb-mv-header">
        <div>
          <h1>Menu Visibility</h1>
          <p>Turn sections and pages off to hide them from the admin menu for Admins, Managers and Kitchen staff at every food court. You always see the full menu.</p>
        </div>
        <div className="bb-mv-summary">
          <span>{hiddenCount ? `${hiddenCount} hidden` : "Everything shown"}</span>
          {hiddenCount > 0 && <Button variant="outline" size="sm" disabled={save.isPending} onClick={() => save.mutate(EMPTY_NAVIGATION_VISIBILITY)}>Show all</Button>}
        </div>
      </header>
      <p className="bb-mv-note">Hiding only changes the menu. A hidden page still opens from a link, and nobody's permissions change.</p>
      {query.isError && <p role="alert" className="bb-mv-error">Couldn't load the current settings. <Button variant="link" onClick={() => query.refetch()}>Retry</Button></p>}

      <div className="bb-mv-grid">
        {ADMIN_NAVIGATION.map(({ section, icon: SectionIcon, items }) => {
          const sectionHidden = hiddenSections.has(section);
          const single = section === "Dashboard";
          return (
            <section key={section} className="bb-mv-card" data-hidden={sectionHidden ? "true" : "false"} aria-labelledby={"mv-" + section}>
              {!single && <div className="bb-mv-row bb-mv-section-row">
                <span className="bb-mv-icon">{SectionIcon && <SectionIcon weight="duotone" aria-hidden="true" />}</span>
                <span className="bb-mv-label">
                  <strong id={"mv-" + section}>{section}</strong>
                  <small>{sectionHidden ? "Whole section hidden" : `${items.filter(i => !hiddenPages.has(i.to)).length} of ${items.length} pages shown`}</small>
                </span>
                <Switch checked={!sectionHidden} disabled={busy} aria-label={`Show ${section} section`}
                  onCheckedChange={() => save.mutate(toggleHidden(visibility, "hiddenSections", section))} />
              </div>}
              <ul className="bb-mv-pages">
                {items.map(item => {
                  const superOnly = item.roles.length === 1 && item.roles[0] === ROLE.SUPER_ADMIN;
                  const hidden = hiddenPages.has(item.to);
                  const Icon = item.icon;
                  return (
                    <li key={item.to} className="bb-mv-row" data-hidden={hidden || sectionHidden ? "true" : "false"}>
                      {Icon && <Icon className="bb-mv-page-icon" aria-hidden="true" />}
                      <span className="bb-mv-label">
                        <span id={"mv-" + item.to}>{item.label}</span>
                        {superOnly && <small>Only Super Admins see this page</small>}
                      </span>
                      {!superOnly && <Switch checked={!hidden} disabled={busy} aria-labelledby={"mv-" + item.to}
                        onCheckedChange={() => save.mutate(toggleHidden(visibility, "hiddenPages", item.to))} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}
