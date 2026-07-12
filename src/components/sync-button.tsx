"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SyncButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = syncing || isPending;

  async function handleSync() {
    setSyncing(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/likes/sync", { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error ?? "Sync failed");
      }
      setMessage(
        body.newLikes === 0
          ? "Up to date"
          : `${body.newLikes} new like${body.newLikes === 1 ? "" : "s"}`
      );
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {message && !busy && (
        <span className="text-sm text-muted-foreground" role="status">
          {message}
        </span>
      )}
      {error && !busy && (
        <span className="text-sm text-destructive" role="alert">
          {error}
        </span>
      )}
      <Button onClick={handleSync} disabled={busy} variant="outline" className="gap-2">
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4" aria-hidden="true" />
        )}
        {busy ? "Syncing…" : "Sync now"}
      </Button>
    </div>
  );
}
