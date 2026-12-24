import { Link, useRouter } from "@tanstack/react-router";

/**
 * Goes back to the screen the person came from. `to` is only used when there is nothing to go
 * back to, for example after opening the page from a link. Pushing `to` every time would leave
 * people bouncing between two screens when they swipe back.
 */
export default function BackLink({ children, ...props }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || !router.history.canGoBack()) return;
        event.preventDefault();
        router.history.back();
      }}
    >
      {children}
    </Link>
  );
}
