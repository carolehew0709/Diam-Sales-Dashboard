import { api, ApiError, currentUser } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { hasEngineeringImportAccess } from "@/lib/engineering-access";
import { canReviewImport } from "@/lib/import-review";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    if (
      !["superadmin", "region_admin", "editor"].includes(user.role) ||
      user.systemIdentity
    )
      throw new ApiError(403, "Import access required");
    const query = request ? new URL(request.url).searchParams : undefined;
    const engineering = query?.get("kind") === "engineering";
    if (engineering && !hasEngineeringImportAccess(user))
      throw new ApiError(403, "common.noAccess");
    const state = await repository.read();
    const visible = state.batches.filter((b) =>
      !!b.engineeringSnapshot === engineering && canReviewImport(user, b),
    );
    if (query?.get("id")) {
      const batch = visible.find((b) => b.id === query.get("id"));
      if (!batch) throw new ApiError(404, "Review batch not found.");
      return { ok: true, batch };
    }
    if (query?.get("summary") === "1")
      return {
        ok: true,
        batches: visible.map(
          ({
            id,
            fileName,
            sourceType,
            status,
            entityIds,
            submittedBy,
            submittedAt,
            publishedAt,
            publishedBy,
            revision,
            engineeringSnapshot,
          }) => ({
            id,
            fileName,
            sourceType,
            status,
            entityIds,
            submittedBy,
            submittedAt,
            publishedAt,
            publishedBy,
            revision,
            ...(engineeringSnapshot ? { engineeringSnapshot: {
              teamId: engineeringSnapshot.teamId,
              reportDate: engineeringSnapshot.reportDate,
            } } : {}),
          }),
        ),
      };
    return { ok: true, batches: visible };
  });
}
