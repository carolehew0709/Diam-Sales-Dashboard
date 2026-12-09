import type { Entity, User, WorkspaceModule } from "./types";
import {
  isDepartmentPage,
  isSalesPage,
  type DepartmentPage,
  type Page,
} from "./routes";

const salesModules: WorkspaceModule[] = [
  "overview",
  "pipeline",
  "sales-operations",
  "ar-aging",
];
export const workspaceModules: WorkspaceModule[] = [
  ...salesModules,
  "quotation",
  "engineering-dashboard",
  "freight-quotation",
  "logistics-statistics",
];

function configuredModule(user: User, module: WorkspaceModule) {
  const internalLogistics = module === "freight-quotation" || module === "logistics-statistics";
  if (internalLogistics && user.systemIdentity) return false;
  return user.access
    ? user.access.modules.includes(module)
    : (!internalLogistics && module !== "engineering-dashboard") || user.role === "superadmin";
}

/** Configured access for editing, including disabled accounts and legacy defaults. */
export function userAccessPolicy(user: User): NonNullable<User["access"]> {
  return {
    modules: workspaceModules.filter((module) =>
      configuredModule(user, module),
    ),
    export: user.salesTeamPermissions === undefined && user.access?.export !== false,
  };
}

export function canAccessModule(user: User, module: WorkspaceModule) {
  return !user.disabled && configuredModule(user, module);
}

export function canAccessDepartment(user: User, page: DepartmentPage) {
  switch (page) {
    case "sales":
      return salesModules.some((module) => canAccessModule(user, module));
    case "engineering":
      return canAccessModule(user, "engineering-dashboard");
    case "extra-tools":
      return canAccessModule(user, "quotation");
    case "logistics":
      return canAccessModule(user, "freight-quotation") || canAccessModule(user, "logistics-statistics");
  }
}

export function canAccessPage(user: User, page: Page) {
  if (page === "suppliers-portal") return canAccessSuppliersPortal(user);
  if (isDepartmentPage(page)) return canAccessDepartment(user, page);
  const module =
    isSalesPage(page) || page === "analysis" || page === "business-units"
      ? "overview"
      : page;
  return (
    !workspaceModules.includes(module as WorkspaceModule) ||
    canAccessModule(user, module as WorkspaceModule)
  );
}

export function canAccessSuppliersPortal(user: User) {
  return !user.systemIdentity && user.region === "APAC" && canManageUsers(user);
}

export function canExportData(user: User) {
  return !user.disabled && user.salesTeamPermissions === undefined && user.access?.export !== false;
}

export function validUserAccess(
  value: unknown,
): value is NonNullable<User["access"]> {
  if (!value || typeof value !== "object") return false;
  const access = value as Partial<NonNullable<User["access"]>>;
  return (
    typeof access.export === "boolean" &&
    Array.isArray(access.modules) &&
    access.modules.every((module) => workspaceModules.includes(module))
  );
}
export function canView(user: User, entity: Entity) {
  if (user.disabled) return false;
  if (user.role === "superadmin") return entity.region === "APAC";
  const grants = user.salesTeamPermissions === undefined
    ? user.permissions : user.salesTeamEntityPermissions;
  return (
    (user.region === entity.region || user.crossRegionView) &&
    (grants?.[entity.id]?.includes("view") ?? false)
  );
}
export function canEdit(user: User, entity: Entity) {
  if (user.salesTeamPermissions !== undefined || !canView(user, entity)) return false;
  if (user.role === "superadmin") return true;
  if (user.region !== entity.region) return false;
  return (
    ["region_admin", "editor"].includes(user.role) &&
    (user.permissions[entity.id]?.includes("edit") ?? false)
  );
}
export function canPublish(user: User, entity: Entity) {
  return (
    ["superadmin", "region_admin"].includes(user.role) && canEdit(user, entity)
  );
}
export function canManageUsers(user: User) {
  return !user.disabled && user.role === "superadmin";
}
export function publicUser(user: User) {
  const { passwordHash, ...safe } = user;
  return safe;
}
