import Link from "next/link";

import { HomeDemo } from "@/components/home-demo";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-4">
      {/* Hero */}
      <section className="border-b-4 border-foreground py-16 md:py-24">
        <h1 className="max-w-4xl text-5xl font-bold uppercase leading-[0.95] tracking-tight md:text-7xl">
          See what each stay actually provides
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
          Compare stays side by side, then share your shortlist with friends
          so you can decide together where to stay.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button nativeButton={false} size="lg" render={<Link href="/brief" />}>
            Build a decision brief
          </Button>
          <Button nativeButton={false} size="lg" render={<Link href="/compare" />}>
            Compare two Airbnbs
          </Button>
        </div>
      </section>

      <HomeDemo />

      {/* CTA */}
      <section className="mb-8 flex flex-col items-start gap-4 border-2 border-foreground p-8 md:p-12">
        <h2 className="max-w-2xl text-3xl font-bold uppercase tracking-tight md:text-4xl">
          Share your shortlist. Choose together.
        </h2>
        <p className="max-w-xl text-muted-foreground">
          Select <strong className="text-foreground">Share</strong> on your
          comparison or decision brief, then paste the link into your group chat.
          Everyone can see the same options and weigh in before you book.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button nativeButton={false} size="lg" render={<Link href="/compare" />}>
            Compare two Airbnbs
          </Button>
          <Button nativeButton={false} variant="outline" size="lg" render={<Link href="/compare#sample" />}>
            See an example
          </Button>
        </div>
      </section>
    </div>
  );
}
