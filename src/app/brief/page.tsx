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
      <h1 className="sr-only">Decision brief</h1>
      <DecisionWorkspace />
    </div>
  );
}
