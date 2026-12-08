import { createFileRoute, redirect } from "@tanstack/react-router";

// Preserve existing bookmarks while consolidating browsing on Home.
export const Route = createFileRoute("/search")({
  beforeLoad: () => { throw redirect({ to: "/", hash: "All", replace: true }); },
});
