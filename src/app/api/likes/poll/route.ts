import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { pollNewLikes, RateLimitError } from "@/lib/x";

/**
 * Lightweight endpoint the dashboard polls while open. Checks the newest
 * page of liked tweets and returns anything not seen before.
 */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { newPosts, rateLimit } = await pollNewLikes(session.user.id);
    return NextResponse.json({
      newPosts: newPosts.map((p) => ({
        tweetId: p.tweetId,
        text: p.text,
        authorName: p.authorName,
        authorUsername: p.authorUsername,
      })),
      rateLimit,
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      // Tell the client when the window resets so it can wait, not hammer.
      return NextResponse.json({ rateLimited: true, reset: err.reset }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "Poll failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
