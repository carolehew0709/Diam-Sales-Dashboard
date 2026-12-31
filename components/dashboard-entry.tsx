"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

const DashboardApp = dynamic(() => import("./dashboard-app"));

// Keep the internal workspace mounted across locale and section changes.
// Supplier invitations only need the guest form and shared feedback.
export function DashboardEntry() {
  const pathname = usePathname();
  return pathname.split("/")[2] === "freight-offer" ? null : <DashboardApp />;
}
