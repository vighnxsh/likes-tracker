import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, HeartOff, Search, SearchX } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LikeWatcher } from "@/components/like-watcher";
import { SyncButton } from "@/components/sync-button";
import { TweetCard } from "@/components/tweet-card";
import { formatRelative } from "@/lib/format";

const PAGE_SIZE = 20;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const session = await auth();
  // The layout redirects unauthenticated users, but pages render concurrently
  // with layouts, so guard here too rather than asserting a session exists.
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;
  const { q = "", page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const where = {
    userId,
    // Only likes made after tracking began — baseline likes stay hidden.
    preTracked: false,
    ...(q
      ? {
          OR: [
            { text: { contains: q, mode: "insensitive" as const } },
            { authorUsername: { contains: q, mode: "insensitive" as const } },
            { authorName: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  // Dynamic server component — reading the clock per request is intended.
  // eslint-disable-next-line react-hooks/purity
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [posts, total, totalAll, thisWeek, lastSync] = await Promise.all([
    prisma.likedPost.findMany({
      where,
      orderBy: { firstSeenAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.likedPost.count({ where }),
    prisma.likedPost.count({ where: { userId, preTracked: false } }),
    prisma.likedPost.count({
      where: { userId, preTracked: false, firstSeenAt: { gte: weekAgo } },
    }),
    prisma.syncLog.findFirst({
      where: { userId, status: { not: "running" } },
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Timeline</h1>
          <p className="text-sm text-muted-foreground">
            {lastSync
              ? `Last synced ${formatRelative(lastSync.startedAt)}`
              : "Not synced yet"}
          </p>
        </div>
        <SyncButton />
      </div>

      <LikeWatcher />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="New likes tracked" value={totalAll} />
        <StatCard label="New this week" value={thisWeek} />
      </div>

      <form method="GET" action="/dashboard" role="search" className="relative">
        <label htmlFor="q" className="sr-only">
          Search your likes
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search by keyword or author…"
          className="pl-9"
        />
      </form>

      {posts.length === 0 ? (
        q ? (
          <EmptyState
            icon={SearchX}
            title={`No likes matching “${q}”`}
            description="Try a different keyword, or clear the search to see everything."
            action={
              <Button asChild variant="outline">
                <Link href="/dashboard">Clear search</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={HeartOff}
            title="No new likes yet"
            description="Your existing likes are ignored — like a post on X and it'll show up here within seconds."
            action={<SyncButton />}
          />
        )
      ) : (
        <>
          <div className="space-y-4">
            {posts.map((post) => (
              <TweetCard key={post.id} post={post} />
            ))}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-between"
            >
              <PageLink
                href={pageHref(q, page - 1)}
                disabled={page <= 1}
                label="Previous"
                icon={<ChevronLeft className="size-4" aria-hidden="true" />}
              />
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <PageLink
                href={pageHref(q, page + 1)}
                disabled={page >= totalPages}
                label="Next"
                icon={<ChevronRight className="size-4" aria-hidden="true" />}
                iconAfter
              />
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function pageHref(q: string, page: number) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/dashboard${qs ? `?${qs}` : ""}`;
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
          {value.toLocaleString()}
        </p>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
        <Icon className="size-8 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {action}
      </CardContent>
    </Card>
  );
}

function PageLink({
  href,
  disabled,
  label,
  icon,
  iconAfter,
}: {
  href: string;
  disabled: boolean;
  label: string;
  icon: React.ReactNode;
  iconAfter?: boolean;
}) {
  if (disabled) {
    return (
      <Button variant="outline" disabled className="gap-1">
        {!iconAfter && icon}
        {label}
        {iconAfter && icon}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" className="gap-1">
      <Link href={href}>
        {!iconAfter && icon}
        {label}
        {iconAfter && icon}
      </Link>
    </Button>
  );
}
