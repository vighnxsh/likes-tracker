import { redirect } from "next/navigation";
import { Heart, LineChart, History } from "lucide-react";
import { auth, signIn } from "@/auth";
import { Button } from "@/components/ui/button";

const features = [
  {
    icon: History,
    title: "Full like history",
    description:
      "Every post you like is captured and stored, so nothing disappears when it gets deleted or buried.",
  },
  {
    icon: LineChart,
    title: "Trends & analytics",
    description:
      "See how your liking activity changes over time, and which authors and topics you like most.",
  },
  {
    icon: Heart,
    title: "Search your likes",
    description:
      "Filter by keyword or date and find that one post you liked three months ago in seconds.",
  },
];

export default async function Home() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-8 px-4 py-24 text-center md:px-6">
        <div className="flex size-14 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Heart className="size-7" aria-hidden="true" />
        </div>
        <div className="space-y-4">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            Your X likes, remembered forever
          </h1>
          <p className="mx-auto max-w-prose text-lg text-muted-foreground">
            Like Tracker keeps a searchable history of every post you like on
            X, with analytics on your habits over time.
          </p>
        </div>
        <form
          action={async () => {
            "use server";
            await signIn("twitter", { redirectTo: "/dashboard" });
          }}
        >
          <Button type="submit" size="lg" className="gap-2">
            <XLogo />
            Sign in with X
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">
          Read-only access. We never post or like on your behalf.
        </p>
      </section>

      <section className="border-t bg-muted/40">
        <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-16 md:grid-cols-3 md:px-6">
          {features.map((f) => (
            <div key={f.title} className="space-y-2">
              <f.icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <h2 className="font-medium">{f.title}</h2>
              <p className="text-sm text-muted-foreground">{f.description}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function XLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}
