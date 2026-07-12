import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

const X_API = "https://api.x.com/2";

// Refresh the token a minute before it actually expires to avoid races.
const EXPIRY_BUFFER_SECONDS = 60;

export type XTweet = {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  public_metrics?: Record<string, number>;
  entities?: Record<string, unknown>;
  attachments?: { media_keys?: string[] };
};

type XUser = {
  id: string;
  name: string;
  username: string;
  profile_image_url?: string;
};

type XMedia = {
  media_key: string;
  type: string;
  url?: string;
  preview_image_url?: string;
};

type LikedTweetsResponse = {
  data?: XTweet[];
  includes?: { users?: XUser[]; media?: XMedia[] };
  meta?: { next_token?: string; result_count?: number };
  status?: number;
  title?: string;
  detail?: string;
};

async function refreshAccessToken(accountId: string, refreshToken: string) {
  const clientId = process.env.AUTH_TWITTER_ID!;
  const clientSecret = process.env.AUTH_TWITTER_SECRET!;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const res = await fetch(`${X_API}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token refresh failed (${res.status}): ${body}`);
  }

  const tokens: {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  } = await res.json();

  return prisma.account.update({
    where: { id: accountId },
    data: {
      access_token: tokens.access_token,
      // X rotates refresh tokens; keep the old one if none is returned.
      refresh_token: tokens.refresh_token ?? refreshToken,
      expires_at: Math.floor(Date.now() / 1000) + tokens.expires_in,
    },
  });
}

/**
 * Returns a valid access token + the X user id for a user, refreshing the
 * token first if it is expired or about to expire.
 */
export async function getXCredentials(userId: string) {
  let account = await prisma.account.findFirst({
    where: { userId, provider: "twitter" },
  });
  if (!account?.access_token) {
    throw new Error("No connected X account");
  }

  const now = Math.floor(Date.now() / 1000);
  if (account.expires_at && account.expires_at <= now + EXPIRY_BUFFER_SECONDS) {
    if (!account.refresh_token) {
      throw new Error("Access token expired and no refresh token stored");
    }
    account = await refreshAccessToken(account.id, account.refresh_token);
  }

  return {
    accessToken: account.access_token!,
    xUserId: account.providerAccountId,
  };
}

/** Rate-limit state parsed from X's response headers (per-user window). */
export type RateLimit = {
  remaining: number | null;
  /** Unix seconds when the window resets. */
  reset: number | null;
};

function readRateLimit(res: Response): RateLimit {
  const remaining = res.headers.get("x-rate-limit-remaining");
  const reset = res.headers.get("x-rate-limit-reset");
  return {
    remaining: remaining !== null ? Number(remaining) : null,
    reset: reset !== null ? Number(reset) : null,
  };
}

async function fetchLikedTweets(
  accessToken: string,
  xUserId: string,
  paginationToken?: string
): Promise<{ body: LikedTweetsResponse; rateLimit: RateLimit }> {
  const params = new URLSearchParams({
    max_results: "100",
    "tweet.fields": "created_at,public_metrics,attachments,entities,author_id",
    expansions: "author_id,attachments.media_keys",
    "user.fields": "name,username,profile_image_url",
    "media.fields": "url,preview_image_url,type",
  });
  if (paginationToken) params.set("pagination_token", paginationToken);

  const res = await fetch(
    `${X_API}/users/${xUserId}/liked_tweets?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (res.status === 429) {
    throw new RateLimitError(readRateLimit(res).reset);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`liked_tweets failed (${res.status}): ${body}`);
  }
  return { body: await res.json(), rateLimit: readRateLimit(res) };
}

export class RateLimitError extends Error {
  /** Unix seconds when the window resets, if X reported it. */
  readonly reset: number | null;
  constructor(reset: number | null = null) {
    super("X API rate limit reached. Try again later.");
    this.name = "RateLimitError";
    this.reset = reset;
  }
}

/**
 * Stores the tweets from one liked_tweets page that we haven't seen before.
 * `preTracked` marks them as baseline (hidden) vs. genuinely new. Returns the
 * tweet ids that were newly inserted.
 */
async function persistPage(
  userId: string,
  res: LikedTweetsResponse,
  preTracked: boolean
) {
  const tweets = res.data ?? [];
  if (tweets.length === 0) return [];

  const users = new Map((res.includes?.users ?? []).map((u) => [u.id, u]));
  const media = new Map(
    (res.includes?.media ?? []).map((m) => [m.media_key, m])
  );

  const existing = await prisma.likedPost.findMany({
    where: { userId, tweetId: { in: tweets.map((t) => t.id) } },
    select: { tweetId: true },
  });
  const known = new Set(existing.map((e) => e.tweetId));
  const fresh = tweets.filter((t) => !known.has(t.id));
  if (fresh.length === 0) return [];

  await prisma.likedPost.createMany({
    data: fresh.map((t) => {
      const author = t.author_id ? users.get(t.author_id) : undefined;
      const tweetMedia = (t.attachments?.media_keys ?? [])
        .map((k) => media.get(k))
        .filter(Boolean);
      return {
        userId,
        tweetId: t.id,
        text: t.text,
        authorId: t.author_id,
        authorName: author?.name,
        authorUsername: author?.username,
        authorAvatar: author?.profile_image_url,
        tweetCreatedAt: t.created_at ? new Date(t.created_at) : null,
        preTracked,
        metrics: (t.public_metrics ?? undefined) as Prisma.InputJsonValue | undefined,
        entities: (t.entities ?? undefined) as Prisma.InputJsonValue | undefined,
        media: tweetMedia.length
          ? (tweetMedia as unknown as Prisma.InputJsonValue)
          : undefined,
      };
    }),
    skipDuplicates: true,
  });

  return fresh.map((t) => t.id);
}

/**
 * The core forward-only check. Fetches ONLY the newest page of likes (never
 * paginates into history) and stores unseen ones.
 *
 * On the very first run for a user it establishes the baseline: the current
 * likes are recorded as `preTracked` (hidden) and `likeTrackingSince` is
 * stamped, so nothing already liked shows up. Every run after that stores new
 * likes as visible and returns them.
 */
export async function checkNewLikes(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { likeTrackingSince: true },
  });
  const isBaseline = !user?.likeTrackingSince;

  const { accessToken, xUserId } = await getXCredentials(userId);
  const { body, rateLimit } = await fetchLikedTweets(accessToken, xUserId);
  const freshIds = await persistPage(userId, body, isBaseline);

  if (isBaseline) {
    // First contact: everything currently liked is history, not "new".
    await prisma.user.update({
      where: { id: userId },
      data: { likeTrackingSince: new Date() },
    });
    return { newPosts: [], rateLimit, baseline: true };
  }

  const newPosts = freshIds.length
    ? await prisma.likedPost.findMany({
        where: { userId, tweetId: { in: freshIds } },
        orderBy: { firstSeenAt: "desc" },
      })
    : [];

  return { newPosts, rateLimit, baseline: false };
}

/** Lightweight check used by the live watcher (no SyncLog row). */
export async function pollNewLikes(userId: string) {
  const { newPosts, rateLimit } = await checkNewLikes(userId);
  return { newPosts, rateLimit };
}

/**
 * Manual "Sync now" / daily cron entry point. Same forward-only check, but
 * wrapped in a SyncLog row for history.
 */
export async function syncLikesForUser(userId: string) {
  const log = await prisma.syncLog.create({ data: { userId } });

  try {
    const { newPosts } = await checkNewLikes(userId);
    await prisma.syncLog.update({
      where: { id: log.id },
      data: { status: "success", newLikes: newPosts.length, finishedAt: new Date() },
    });
    return { newLikes: newPosts.length };
  } catch (err) {
    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "error",
        error: err instanceof Error ? err.message : String(err),
        finishedAt: new Date(),
      },
    });
    throw err;
  }
}
