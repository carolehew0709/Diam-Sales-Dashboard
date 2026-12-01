import { engineeringTeams, type EngineeringTeamId } from "./engineering";
import { canAccessModule } from "./permissions";
import type { User } from "./types";

export const engineeringTeamIds = Object.keys(
  engineeringTeams,
) as EngineeringTeamId[];

export function isEngineeringTeamId(
  value: unknown,
): value is EngineeringTeamId {
  return typeof value === "string" && Object.hasOwn(engineeringTeams, value);
}

export function hasEngineeringAccess(user: User) {
  return (
    user.region === "APAC" &&
    !user.systemIdentity &&
    canAccessModule(user, "engineering-dashboard")
  );
}

export function canViewEngineeringTeam(user: User, teamId: EngineeringTeamId) {
  return (
    isEngineeringTeamId(teamId) &&
    hasEngineeringAccess(user) &&
    (user.role === "superadmin" ||
      user.engineeringTeamPermissions?.[teamId]?.includes("view") === true)
  );
}

export function canEditEngineeringTeam(user: User, teamId: EngineeringTeamId) {
  return (
    canViewEngineeringTeam(user, teamId) &&
    (user.role === "superadmin" ||
      (["region_admin", "editor"].includes(user.role) &&
        user.engineeringTeamPermissions?.[teamId]?.includes("edit") === true))
  );
}

export function canPublishEngineeringTeam(
  user: User,
  teamId: EngineeringTeamId,
) {
  return (
    ["superadmin", "region_admin"].includes(user.role) &&
    canEditEngineeringTeam(user, teamId)
  );
}

export function hasEngineeringImportAccess(user: User) {
  return engineeringTeamIds.some((id) => canEditEngineeringTeam(user, id));
}

export function validEngineeringTeamPermissions(
  value: unknown,
): value is NonNullable<User["engineeringTeamPermissions"]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([id, permissions]) =>
      isEngineeringTeamId(id) &&
      Array.isArray(permissions) &&
      permissions.every(
        (permission) => permission === "view" || permission === "edit",
      ) &&
      (!permissions.includes("edit") || permissions.includes("view")),
  );
}
