import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { syncLikesForUser } from "@/lib/x";

export const maxDuration = 300;

/** Manual sync for the signed-in user (triggered from the dashboard). */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { newLikes } = await syncLikesForUser(session.user.id);
    return NextResponse.json({ newLikes });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

/** Daily cron: syncs every connected user. Protected by CRON_SECRET. */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accounts = await prisma.account.findMany({
    where: { provider: "twitter" },
    select: { userId: true },
  });

  const results: Record<string, string> = {};
  for (const { userId } of accounts) {
    try {
      const { newLikes } = await syncLikesForUser(userId);
      results[userId] = `ok (${newLikes} new)`;
    } catch (err) {
      results[userId] = err instanceof Error ? err.message : "failed";
    }
  }

  return NextResponse.json({ synced: accounts.length, results });
}
