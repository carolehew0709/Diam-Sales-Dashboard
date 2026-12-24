import { api, ApiError, currentUser } from "@/lib/auth";
import { businessDate } from "@/lib/engineering";
import {
  canViewEngineeringTeam,
  engineeringTeamIds,
  hasEngineeringAccess,
  hasEngineeringImportAccess,
  isEngineeringTeamId,
} from "@/lib/engineering-access";
import { readReport } from "@/lib/report-reader";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    if (!hasEngineeringAccess(user)) throw new ApiError(403, "common.noAccess");
    const team = new URL(request.url).searchParams.get("team");
    const teams = engineeringTeamIds.filter((id) =>
      canViewEngineeringTeam(user, id),
    );
    if (team !== null && (!isEngineeringTeamId(team) || !teams.includes(team)))
      throw new ApiError(403, "common.noAccess");
    const state = await readReport("engineering", user, team);
    return {
      ok: true,
      teams,
      snapshots: (state.engineeringSnapshots ?? []).filter(
        (snapshot) =>
          teams.includes(snapshot.teamId) &&
          (team === null || snapshot.teamId === team),
      ),
      revision: state.revision,
      businessDate: businessDate(),
      canImport: hasEngineeringImportAccess(user),
    };
  });
}
