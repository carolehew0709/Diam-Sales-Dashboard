"use client";

import {
  BarChart3,
  GitBranch,
  Layers3,
  Target,
  TrendingUp,
  Truck,
  WalletCards,
} from "lucide-react";
import {
  WorkspaceCard,
  WorkspaceLanding,
} from "@/components/workspace-landing";
import { hasReceivablesAccess } from "@/lib/receivables";
import { canAccessModule } from "@/lib/permissions";
import type { User } from "@/lib/types";

const salesCards = [
  {
    page: "overview",
    title: "nav.performance",
    description: "home.salesDescription",
    icon: BarChart3,
    tag: "home.salesTag",
    features: [
      { label: "home.featureSales", icon: TrendingUp },
      { label: "home.featureOrders", icon: Layers3 },
      { label: "home.featureBudget", icon: Target },
    ],
    action: "home.openSales",
  },
  {
    page: "ar-aging",
    title: "ar.title",
    description: "ar.homeDescription",
    icon: WalletCards,
    tag: "ar.homeTag",
    features: [
      { label: "ar.featureAging" },
      { label: "ar.featureTeams" },
      { label: "ar.featureReceipts" },
    ],
    action: "ar.homeOpen",
  },
  {
    page: "pipeline",
    title: "pipeline.title",
    description: "pipeline.homeDescription",
    icon: GitBranch,
    tag: "pipeline.homeTag",
    features: [
      { label: "pipeline.weeklyStatus" },
      { label: "pipeline.cumulative" },
      { label: "pipeline.keyProjects" },
    ],
    action: "pipeline.open",
  },
  {
    page: "sales-operations",
    title: "salesOps.title",
    description: "salesOps.homeDescription",
    icon: Truck,
    tag: "salesOps.homeTag",
    features: [
      { label: "salesOps.byTeam" },
      { label: "salesOps.byWeek" },
      { label: "salesOps.byCustomer" },
    ],
    action: "salesOps.open",
  },
] as const;

export function WorkspaceHome({ user }: { user: User }) {
  return (
    <WorkspaceLanding
      name={user.name}
      title="departments.salesWorkspace"
      description="home.intro"
    >
      {salesCards
        .filter(({ page }) =>
          page === "ar-aging"
            ? hasReceivablesAccess(user)
            : canAccessModule(user, page),
        )
        .map((card) => (
          <WorkspaceCard key={card.page} {...card} />
        ))}
    </WorkspaceLanding>
  );
}
