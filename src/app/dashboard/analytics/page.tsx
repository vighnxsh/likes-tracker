import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LikesChart, type DailyCount } from "@/components/likes-chart";

export const metadata = { title: "Analytics" };

const DAYS = 30;
const ENTITY_SAMPLE = 500;

type Entities = {
  urls?: { expanded_url?: string; display_url?: string }[];
  hashtags?: { tag?: string }[];
};

export default async function AnalyticsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;

  const since = new Date();
  since.setDate(since.getDate() - (DAYS - 1));
  since.setHours(0, 0, 0, 0);

  const [recent, topAuthors, sample] = await Promise.all([
    prisma.likedPost.findMany({
      where: { userId, preTracked: false, firstSeenAt: { gte: since } },
      select: { firstSeenAt: true },
    }),
    prisma.likedPost.groupBy({
      by: ["authorUsername", "authorName"],
      where: { userId, preTracked: false, authorUsername: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { authorUsername: "desc" } },
      take: 8,
    }),
    prisma.likedPost.findMany({
      where: { userId, preTracked: false },
      orderBy: { firstSeenAt: "desc" },
      take: ENTITY_SAMPLE,
      select: { entities: true },
    }),
  ]);

  if (recent.length === 0 && sample.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <BarChart3 className="size-8 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">Nothing to analyze yet</p>
              <p className="text-sm text-muted-foreground">
                Sync your likes first, then come back for the charts.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/dashboard">Go to timeline</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Likes per day for the chart, including empty days.
  const byDay = new Map<string, number>();
  for (const { firstSeenAt } of recent) {
    const key = firstSeenAt.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  const daily: DailyCount[] = [];
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    daily.push({
      date: key,
      label: d.toLocaleDateString("en", { month: "short", day: "numeric" }),
      count: byDay.get(key) ?? 0,
    });
  }

  // Top domains and hashtags from the most recent posts' entities.
  const domains = new Map<string, number>();
  const hashtags = new Map<string, number>();
  for (const { entities } of sample) {
    const e = (entities ?? {}) as Entities;
    for (const url of e.urls ?? []) {
      if (!url.expanded_url) continue;
      try {
        const host = new URL(url.expanded_url).hostname.replace(/^www\./, "");
        if (host === "x.com" || host === "twitter.com") continue;
        domains.set(host, (domains.get(host) ?? 0) + 1);
      } catch {
        // skip malformed URLs
      }
    }
    for (const tag of e.hashtags ?? []) {
      if (tag.tag) hashtags.set(tag.tag, (hashtags.get(tag.tag) ?? 0) + 1);
    }
  }
  const topDomains = [...domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const topHashtags = [...hashtags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>

      <Card>
        <CardHeader>
          <CardTitle>Like activity</CardTitle>
          <CardDescription>New likes tracked per day, last {DAYS} days</CardDescription>
        </CardHeader>
        <CardContent>
          <LikesChart data={daily} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <RankedList
          title="Top authors"
          description="Accounts you like the most"
          items={topAuthors.map((a) => ({
            label: `@${a.authorUsername}`,
            sublabel: a.authorName ?? undefined,
            count: a._count._all,
            href: `https://x.com/${a.authorUsername}`,
          }))}
        />
        <RankedList
          title="Top domains"
          description="Sites linked in posts you like"
          items={topDomains.map(([host, count]) => ({ label: host, count }))}
        />
        <RankedList
          title="Top hashtags"
          description="Hashtags in posts you like"
          items={topHashtags.map(([tag, count]) => ({ label: `#${tag}`, count }))}
        />
      </div>
    </div>
  );
}

function RankedList({
  title,
  description,
  items,
}: {
  title: string;
  description: string;
  items: { label: string; sublabel?: string; count: number; href?: string }[];
}) {
  const max = Math.max(1, ...items.map((i) => i.count));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">No data yet.</p>
        ) : (
          <ol className="space-y-3">
            {items.map((item) => (
              <li key={item.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  {item.href ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-sm"
                    >
                      {item.label}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate font-medium">{item.label}</span>
                  )}
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {item.count}
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full bg-muted"
                  role="presentation"
                >
                  <div
                    className="h-full rounded-full bg-chart-1"
                    style={{ width: `${(item.count / max) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
