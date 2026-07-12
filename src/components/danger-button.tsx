"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Destructive action button with a two-step confirm: the first click arms it,
 * the second (within 5s) runs the server action.
 */
export function DangerButton({
  action,
  label,
}: {
  action: () => Promise<void>;
  label: string;
}) {
  const [armed, setArmed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function handleClick() {
    if (!armed) {
      setArmed(true);
      timer.current = setTimeout(() => setArmed(false), 5000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    startTransition(async () => {
      await action();
      setArmed(false);
    });
  }

  return (
    <Button
      variant={armed ? "destructive" : "outline"}
      onClick={handleClick}
      disabled={isPending}
      aria-live="polite"
      className="gap-2"
    >
      {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {isPending ? "Working…" : armed ? "Click again to confirm" : label}
    </Button>
  );
}
