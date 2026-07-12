import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { DangerButton } from "@/components/danger-button";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;

  const [account, likeCount, user] = await Promise.all([
    prisma.account.findFirst({ where: { userId, provider: "twitter" } }),
    prisma.likedPost.count({ where: { userId, preTracked: false } }),
    prisma.user.findUnique({ where: { id: userId } }),
  ]);

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  async function clearLikes() {
    "use server";
    const session = await auth();
    if (!session?.user?.id) return;
    // Clear the new likes we've tracked, but keep the baseline (preTracked)
    // rows — deleting them would make every existing like re-appear as "new".
    await prisma.likedPost.deleteMany({
      where: { userId: session.user.id, preTracked: false },
    });
    await prisma.syncLog.deleteMany({ where: { userId: session.user.id } });
    redirect("/dashboard");
  }

  async function deleteAccount() {
    "use server";
    const session = await auth();
    if (!session?.user?.id) return;
    // Cascades to accounts, sessions, liked posts, and sync logs.
    await prisma.user.delete({ where: { id: session.user.id } });
    redirect("/");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Connected account</CardTitle>
          <CardDescription>
            The X account whose likes are being tracked
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              <AvatarImage
                src={session!.user.image ?? undefined}
                alt={session!.user.name ?? "Your avatar"}
              />
              <AvatarFallback>
                {(session!.user.name ?? "?").slice(0, 2)}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium">{session!.user.name}</p>
              <p className="text-sm text-muted-foreground">
                {likeCount.toLocaleString()} likes tracked
                {user?.createdAt && <> · connected {formatDate(user.createdAt)}</>}
              </p>
            </div>
          </div>
          {!account && (
            <p className="text-sm text-destructive" role="alert">
              No X account connection found. Sign out and sign back in to
              reconnect.
            </p>
          )}
          <form action={handleSignOut}>
            <Button type="submit" variant="outline">
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Danger zone</CardTitle>
          <CardDescription>These actions can’t be undone</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium">Clear like history</p>
              <p className="text-sm text-muted-foreground">
                Delete all tracked likes. Your account stays connected.
              </p>
            </div>
            <DangerButton action={clearLikes} label="Clear history" />
          </div>
          <Separator />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium">Disconnect & delete everything</p>
              <p className="text-sm text-muted-foreground">
                Remove your account, tokens, and all stored data.
              </p>
            </div>
            <DangerButton action={deleteAccount} label="Delete account" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
