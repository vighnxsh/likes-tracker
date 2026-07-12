"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatRelative } from "@/lib/format";

// X allows 75 liked_tweets requests / 15 min per user (measured from the
// x-rate-limit-limit header). At 15s that's 60 req/window — 80% of budget,
// leaving ~15 spare for the manual sync button and the daily cron. The
// header-based guard below keeps us from overrunning if they coincide.
const POLL_INTERVAL_MS = 15 * 1000;
// Pause polling when fewer than this many requests remain in the window,
// so a burst of manual syncs can't push us into a 429.
const RATE_LIMIT_FLOOR = 5;
const MAX_BACKOFF_MS = 15 * 60 * 1000;

type NewPost = {
  tweetId: string;
  text: string;
  authorName: string | null;
  authorUsername: string | null;
};

// Notification.permission has no change event, so we re-emit manually after
// requestPermission() resolves.
const permissionListeners = new Set<() => void>();
function subscribePermission(listener: () => void) {
  permissionListeners.add(listener);
  return () => permissionListeners.delete(listener);
}
function getPermission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

export function LikeWatcher() {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const permission = useSyncExternalStore(
    subscribePermission,
    getPermission,
    () => "unsupported" as const
  );
  const [lastCheck, setLastCheck] = useState<Date | null>(null);
  const [lastNews, setLastNews] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  // Bumped whenever the poll finds new likes. An effect (which runs in React's
  // own commit phase) reacts to it and refreshes — more reliable than calling
  // router.refresh() straight from the async setTimeout callback.
  const [refreshSignal, setRefreshSignal] = useState(0);
  const delayRef = useRef(POLL_INTERVAL_MS);

  useEffect(() => {
    if (refreshSignal === 0) return;
    startTransition(() => router.refresh());
  }, [refreshSignal, router, startTransition]);

  const notify = useCallback((posts: NewPost[]) => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const first = posts[0];
    const author = first.authorUsername ? `@${first.authorUsername}` : "someone";
    const body =
      posts.length === 1
        ? `${author}: ${first.text.slice(0, 120)}`
        : `${author} and ${posts.length - 1} more`;
    try {
      new Notification(
        posts.length === 1 ? "New like tracked" : `${posts.length} new likes tracked`,
        { body, tag: "like-tracker", icon: "/favicon.ico" }
      );
    } catch {
      // Some browsers (e.g. Chrome on Android) require a service worker; ignore.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    // Seconds until a Unix-seconds reset timestamp, floored at one tick.
    const msUntil = (reset: number | null | undefined) =>
      reset ? Math.max(POLL_INTERVAL_MS, reset * 1000 - Date.now()) : MAX_BACKOFF_MS;

    async function tick() {
      try {
        const res = await fetch("/api/likes/poll", { method: "POST" });
        if (cancelled) return;

        if (res.status === 429) {
          // Out of budget — wait for the window to reset, not a fixed backoff.
          const body: { reset?: number | null } = await res.json().catch(() => ({}));
          setRateLimited(true);
          delayRef.current = msUntil(body.reset);
        } else if (res.ok) {
          const body: {
            newPosts?: NewPost[];
            rateLimit?: { remaining: number | null; reset: number | null };
          } = await res.json();

          setLastCheck(new Date());

          // Proactive guard: if the shared per-user budget is nearly spent
          // (e.g. a manual sync ran), coast until the window resets instead
          // of spending the last requests and 429-ing.
          const remaining = body.rateLimit?.remaining;
          if (typeof remaining === "number" && remaining <= RATE_LIMIT_FLOOR) {
            setRateLimited(true);
            delayRef.current = msUntil(body.rateLimit?.reset);
          } else {
            setRateLimited(false);
            delayRef.current = POLL_INTERVAL_MS;
          }

          const posts = body.newPosts ?? [];
          if (posts.length > 0) {
            setLastNews(
              `${posts.length} new like${posts.length === 1 ? "" : "s"} just now`
            );
            notify(posts);
            // Signal the effect above to refresh the server-rendered timeline.
            setRefreshSignal((n) => n + 1);
          }
        }
      } catch {
        // Network hiccup — just try again on the next tick.
        if (!cancelled) delayRef.current = POLL_INTERVAL_MS;
      } finally {
        if (!cancelled) timer = setTimeout(tick, delayRef.current);
      }
    }

    timer = setTimeout(tick, delayRef.current);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [notify]);

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    await Notification.requestPermission();
    permissionListeners.forEach((listener) => listener());
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3">
      <div className="flex items-center gap-2 text-sm">
        <Radio
          className="size-4 text-chart-2 motion-safe:animate-pulse"
          aria-hidden="true"
        />
        <span className="font-medium">Watching for new likes</span>
        <span className="text-muted-foreground" role="status">
          {rateLimited
            ? "· rate limit low, pausing until it resets"
            : lastNews ??
              (lastCheck ? `· checked ${formatRelative(lastCheck)}` : "· checks every 15s")}
        </span>
      </div>

      {permission === "default" && (
        <Button variant="outline" size="sm" onClick={enableNotifications} className="gap-2">
          <Bell className="size-4" aria-hidden="true" />
          Enable notifications
        </Button>
      )}
      {permission === "granted" && (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Bell className="size-4" aria-hidden="true" />
          Notifications on
        </span>
      )}
      {permission === "denied" && (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <BellOff className="size-4" aria-hidden="true" />
          Notifications blocked in browser settings
        </span>
      )}
    </div>
  );
}
