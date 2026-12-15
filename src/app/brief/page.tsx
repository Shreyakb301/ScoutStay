import type { Metadata } from "next";

import { DecisionWorkspace } from "@/components/decision-workspace";

export const metadata: Metadata = {
  title: "Decision briefing",
  description:
    "Compare two to five stays using your trip needs, location signals, cost, and listing evidence.",
};

export default function BriefPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <div className="mb-8 border-b-4 border-foreground pb-5">
        <h1 className="text-4xl font-bold uppercase tracking-tight sm:text-5xl">
          Decision brief
        </h1>
      </div>
      <DecisionWorkspace />
    </div>
  );
}
