"use client";

import {
  BarChart3,
  Building2,
  Calculator,
  DraftingCompass,
  Truck,
  FileText,
  Wrench,
} from "lucide-react";
import {
  WorkspaceCard,
  WorkspaceLanding,
} from "@/components/workspace-landing";
import {
  canAccessDepartment,
  canAccessPage,
  canAccessSuppliersPortal,
} from "@/lib/permissions";
import { departmentPages, type DepartmentPage } from "@/lib/routes";
import type { User } from "@/lib/types";

const departments = {
  sales: {
    title: "departments.sales",
    description: "departments.salesDescription",
    icon: BarChart3,
  },
  engineering: {
    title: "departments.engineering",
    description: "departments.engineeringDescription",
    icon: DraftingCompass,
  },
  logistics: {
    title: "departments.logistics",
    description: "departments.logisticsDescription",
    icon: Truck,
  },
  "extra-tools": {
    title: "departments.extraTools",
    description: "departments.extraToolsDescription",
    icon: Wrench,
  },
} as const;

type Landing = Exclude<DepartmentPage, "sales">;

const departmentCards = {
  engineering: [
    {
      page: "engineering-dashboard",
      title: "departments.engineeringDashboard",
      description: "departments.engineeringDescription",
      icon: DraftingCompass,
      action: "departments.openEngineeringDashboard",
    },
  ],
  logistics: [
    {
      page: "freight-quotation",
      title: "freight.title",
      description: "freight.staffIntro",
      icon: FileText,
      action: "departments.openModule",
    },
    {
      page: "logistics-statistics",
      title: "shipment.title",
      description: "shipment.description",
      icon: BarChart3,
      action: "departments.openModule",
    },
  ],
  "extra-tools": [
    {
      page: "quotation",
      title: "quote.title",
      description: "quote.homeDescription",
      icon: Calculator,
      tag: "quote.homeTag",
      action: "quote.open",
    },
  ],
} as const;

export function DepartmentWorkspace({
  user,
  department,
}: {
  user: User;
  department?: Landing;
}) {
  if (department) {
    return (
      <WorkspaceLanding
        name={user.name}
        {...departments[department]}
        title={
          department === "logistics"
            ? "departments.logisticsWorkspace"
            : departments[department].title
        }
      >
        {departmentCards[department]
          .filter(({ page }) => canAccessPage(user, page))
          .map((card) => <WorkspaceCard key={card.page} {...card} />)}
      </WorkspaceLanding>
    );
  }

  return (
    <WorkspaceLanding
      name={user.name}
      title="home.title"
      description="home.intro"
      sectionTitle="departments.title"
    >
      {departmentPages
        .filter((page) => canAccessDepartment(user, page))
        .map((page) => (
          <WorkspaceCard
            key={page}
            page={page}
            {...departments[page]}
            action="departments.openWorkspace"
          />
        ))}
      {canAccessSuppliersPortal(user) ? (
        <WorkspaceCard
          page="suppliers-portal"
          title="suppliers.title"
          description="suppliers.description"
          icon={Building2}
          action="suppliers.open"
        />
      ) : null}
    </WorkspaceLanding>
  );
}
