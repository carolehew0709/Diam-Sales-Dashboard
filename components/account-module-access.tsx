"use client";

import { useI18n } from "./i18n-provider";
import { userAccessPolicy, workspaceModules } from "@/lib/permissions";
import { canEditEngineeringTeam, canViewEngineeringTeam, engineeringTeamIds } from "@/lib/engineering-access";
import { engineeringTeams } from "@/lib/engineering";
import type { MessageKey } from "@/lib/i18n";
import type { User, WorkspaceModule } from "@/lib/types";
import styles from "./account-module-access.module.css";

export const labels: Record<WorkspaceModule, MessageKey> = {
  overview: "nav.performance",
  pipeline: "pipeline.title",
  "sales-operations": "nav.salesOperations",
  "ar-aging": "ar.nav",
  quotation: "quote.title",
  "engineering-dashboard": "departments.engineeringDashboard",
  "freight-quotation": "freight.title",
  "logistics-statistics": "shipment.title",
};

export function AccountModuleAccess({
  user,
  onChange,
  onEngineeringChange,
}: {
  user: User;
  onChange: (access: NonNullable<User["access"]>) => void;
  onEngineeringChange: (permissions: NonNullable<User["engineeringTeamPermissions"]>) => void;
}) {
  const { tr } = useI18n();
  const access = userAccessPolicy(user);
  return (
    <section
      className={styles.section}
      aria-labelledby="account-module-heading"
    >
      <div className="admin-scope-heading">
        <h3 id="account-module-heading">{tr("admin.moduleAccess")}</h3>
        <p className="muted">{tr("admin.moduleHint")}</p>
      </div>
      <div className={styles.modules}>
        {workspaceModules.map((module) => (
          <label key={module} className={styles.option}>
            <span>{tr(labels[module])}</span>
            <input
              type="checkbox"
              checked={access.modules.includes(module)}
              onChange={(event) =>
                onChange({
                  ...access,
                  modules: workspaceModules.filter((item) =>
                    item === module
                      ? event.target.checked
                      : access.modules.includes(item),
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
      <label className={`${styles.option} ${styles.export}`}>
        <span>
          {tr("admin.exportAccess")}
          <small>{tr("admin.exportHint")}</small>
        </span>
        <input
          type="checkbox"
          checked={access.export}
          disabled={user.salesTeamPermissions !== undefined}
          onChange={(event) =>
            onChange({ ...access, export: event.target.checked })
          }
        />
      </label>
      <p className={styles.note}>{tr("admin.moduleSessionHint")}</p>
      {access.modules.includes("engineering-dashboard") && (
        <section aria-labelledby="engineering-access-heading">
          <div className="admin-scope-heading">
            <h3 id="engineering-access-heading">{tr("engineering.teamAccess")}</h3>
            <p className="muted">{tr("engineering.teamAccessHelp")}</p>
          </div>
          <div className="table-wrap">
            <table className="bu-table admin-permissions-table">
              <thead><tr>
                <th>{tr("engineering.team")}</th>
                <th>{tr("common.view")}</th>
                <th>{tr("common.edit")}</th>
              </tr></thead>
              <tbody>
                {engineeringTeamIds.map((id) => (
                  <tr key={id}>
                    <th scope="row">{engineeringTeams[id]}</th>
                    {(["view", "edit"] as const).map((permission) => (
                      <td key={permission}>
                        <input
                          type="checkbox"
                          aria-label={`${engineeringTeams[id]} ${tr(permission === "view" ? "common.view" : "common.edit")}`}
                          checked={permission === "view" ? canViewEngineeringTeam(user, id) : canEditEngineeringTeam(user, id)}
                          disabled={!!user.disabled || user.role === "superadmin" ||
                            (permission === "edit" && !["region_admin", "editor"].includes(user.role))}
                          onChange={(event) => {
                            const current = user.engineeringTeamPermissions?.[id] ?? [];
                            const next = { ...user.engineeringTeamPermissions };
                            if (permission === "view" && !event.target.checked) delete next[id];
                            else if (permission === "edit") next[id] = event.target.checked ? ["view", "edit"] : ["view"];
                            else next[id] = [...new Set([...current, "view" as const])];
                            onEngineeringChange(next);
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
