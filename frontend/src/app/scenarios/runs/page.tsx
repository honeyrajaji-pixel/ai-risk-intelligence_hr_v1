"use client";

/**
 * Past Scenario Runs — dedicated tab.
 *
 * Reuses the same RunHistoryPanel + CompareModal that previously sat at the
 * bottom of the Macro Shock page, lifted out so analysts can browse historic
 * runs without first running a new shock.
 *
 * Loading a historic run on this page is only useful if we then navigate the
 * user to the Macro Shock page (where the cascade + narrative actually
 * render). The `onLoad` handler does that push.
 */

import { History } from "lucide-react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/shared/PageHeader";
import { CompareModal, RunHistoryPanel } from "../_shared";

export default function PastScenarioRunsPage() {
  const router = useRouter();
  return (
    <div className="space-y-5">
      <PageHeader
        title="Past Scenario Runs"
        subtitle="Every macro shock simulation saved as an audit-ready run, with full elasticity snapshot and the source cluster (if any) preserved."
        icon={History}
      />

      <RunHistoryPanel onLoad={() => router.push("/scenarios/macro")} />
      <CompareModal />
    </div>
  );
}
