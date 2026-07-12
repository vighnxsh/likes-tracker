import Image from "next/image";
import { ExternalLink, Heart, MessageCircle, Repeat2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { formatCount, formatDate, formatRelative } from "@/lib/format";
import type { LikedPost } from "@/generated/prisma/client";

type Metrics = {
  like_count?: number;
  retweet_count?: number;
  reply_count?: number;
};

type MediaItem = {
  media_key: string;
  type: string;
  url?: string;
  preview_image_url?: string;
};

export function TweetCard({ post }: { post: LikedPost }) {
  const metrics = (post.metrics ?? {}) as Metrics;
  const media = (post.media ?? []) as MediaItem[];
  const images = media
    .map((m) => m.url ?? m.preview_image_url)
    .filter((src): src is string => Boolean(src));

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="size-10">
              <AvatarImage
                src={post.authorAvatar ?? undefined}
                alt=""
              />
              <AvatarFallback>
                {(post.authorName ?? "?").slice(0, 2)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-medium">{post.authorName ?? "Unknown"}</p>
              <p className="truncate text-sm text-muted-foreground">
                @{post.authorUsername ?? "unknown"}
                {post.tweetCreatedAt && <> · {formatDate(post.tweetCreatedAt)}</>}
              </p>
            </div>
          </div>
          <a
            href={`https://x.com/i/status/${post.tweetId}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open post on X"
            className="rounded-md p-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </div>

        <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{post.text}</p>

        {images.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {images.slice(0, 4).map((src) => (
              <div
                key={src}
                className="relative aspect-video overflow-hidden rounded-md border"
              >
                <Image
                  src={src}
                  alt="Post media"
                  fill
                  sizes="(max-width: 768px) 50vw, 400px"
                  className="object-cover"
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <MessageCircle className="size-4" aria-hidden="true" />
            {formatCount(metrics.reply_count)}
            <span className="sr-only">replies</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Repeat2 className="size-4" aria-hidden="true" />
            {formatCount(metrics.retweet_count)}
            <span className="sr-only">reposts</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Heart className="size-4" aria-hidden="true" />
            {formatCount(metrics.like_count)}
            <span className="sr-only">likes</span>
          </span>
          <span className="ml-auto" title={new Date(post.firstSeenAt).toLocaleString()}>
            tracked {formatRelative(post.firstSeenAt)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
