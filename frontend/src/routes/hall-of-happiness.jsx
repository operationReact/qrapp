import { createFileRoute, redirect } from "@tanstack/react-router";

// The old address of the Wall of Happiness, kept for saved links.
export const Route = createFileRoute("/hall-of-happiness")({ beforeLoad: () => { throw redirect({ to: "/wall-of-happiness", replace: true }); } });
