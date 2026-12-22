import { randomUUID } from "node:crypto";
import { api, writeApi, ApiError, currentUser, publicUser, sameOrigin } from "@/lib/auth";
import { canManageUsers, validUserAccess } from "@/lib/permissions";
import { storage, passwordHash } from "@/lib/storage";
import { entities } from "@/lib/entities";
import type { User } from "@/lib/types";
import { validSalesTeamPermissions } from "@/lib/sales-team-scope";
import { validEngineeringTeamPermissions } from "@/lib/engineering-access";
export const dynamic = "force-dynamic";
export async function GET() {
  return api(async () => {
    const user = await currentUser();
    if (!canManageUsers(user))
      throw new ApiError(403, "Superadmin access required");
    return { ok: true, actorId: user.id, users: (await storage.readUsers()).map(publicUser) };
  });
}
export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    const actor = await currentUser();
    if (!canManageUsers(actor))
      throw new ApiError(403, "Superadmin access required");
    const b = await request.json();
    const roles = [
      "superadmin",
      "region_admin",
      "editor",
      "viewer",
      "audit_viewer",
    ];
    if (
      !roles.includes(b.role) ||
      typeof b.name !== "string" ||
      !b.name.trim() ||
      typeof b.email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(b.email) ||
      b.region !== "APAC"
    )
      throw new ApiError(400, "Provide name, valid email, role and APAC scope");
    if (
      b.password !== undefined &&
      (typeof b.password !== "string" || b.password.length < 12)
    )
      throw new ApiError(400, "Use a password of at least 12 characters");
    if (b.access !== undefined && !validUserAccess(b.access))
      throw new ApiError(400, "Provide valid module and export permissions");
    if (b.engineeringTeamPermissions !== undefined && !validEngineeringTeamPermissions(b.engineeringTeamPermissions))
      throw new ApiError(400, "engineering.teamAccessHelp");
    const salesTeams = b.salesTeamPermissions;
    if (salesTeams !== undefined && salesTeams !== null &&
        (!validSalesTeamPermissions(salesTeams) || b.role !== "viewer"))
      throw new ApiError(400, "Provide valid sales teams for a viewer account");
    const permissions: User["permissions"] = {};
    for (const e of entities) {
      const p = b.permissions?.[e.id] ?? [];
      if (
        !Array.isArray(p) ||
        p.some((v) => !["view", "edit"].includes(v)) ||
        (p.includes("edit") && !p.includes("view"))
      )
        throw new ApiError(400, "Edit permission also requires View");
      permissions[e.id] = p;
    }
    return storage.transaction((state) => {
      const liveActor = state.users.find((u) => u.id === actor.id);
      if (!liveActor || !canManageUsers(liveActor) ||
          (liveActor.sessionVersion ?? 1) !== (actor.sessionVersion ?? 1))
        throw new ApiError(403, "Superadmin access required");
      const existing = state.users.find((u) => u.id === b.id);
      const scopedTeams = salesTeams === undefined ? existing?.salesTeamPermissions : salesTeams ?? undefined;
      if (scopedTeams !== undefined && b.role !== "viewer")
        throw new ApiError(400, "Sales team restrictions require a viewer account");
      if (!existing && !b.password)
        throw new ApiError(400, "Password is required for a new account");
      if (
        state.users.some(
          (u) =>
            u.email.toLowerCase() === b.email.toLowerCase() &&
            u.id !== existing?.id,
        )
      )
        throw new ApiError(409, "Email already exists");
      if (existing?.id === actor.id && (b.disabled || b.role !== "superadmin"))
        throw new ApiError(400, "Keep your own administrator account active");
      const access = b.access === undefined ? existing?.access : {
        modules: [...new Set<NonNullable<User["access"]>["modules"][number]>(b.access.modules)],
        export: b.access.export,
      };
      const next: User = {
        id: existing?.id ?? randomUUID(),
        name: b.name.trim(),
        email: b.email.toLowerCase(),
        role: b.role,
        region: "APAC",
        crossRegionView: b.crossRegionView === true,
        permissions: scopedTeams === undefined ? permissions : {},
        salesTeamPermissions: scopedTeams,
        salesTeamEntityPermissions: scopedTeams === undefined ? undefined : permissions,
        engineeringTeamPermissions: b.engineeringTeamPermissions ?? existing?.engineeringTeamPermissions,
        access: scopedTeams === undefined ? access : {
          modules: access?.modules ?? [],
          export: false,
        },
        disabled: b.disabled === true,
        passwordHash: b.password
          ? passwordHash(b.password)
          : existing?.passwordHash,
        sessionVersion: (existing?.sessionVersion ?? 0) + 1,
      };
      state.users = state.users.filter((u) => u.id !== next.id).concat(next);
      state.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: actor.id,
        action: "update-user",
        subject: next.id,
      });
      return { ok: true, user: publicUser(next), reauthenticate: next.id === actor.id };
    }, "admin");
  });
}
