import { ApiError, currentUser } from "@/lib/auth";
import { isEngineeringTeamId } from "@/lib/engineering-access";
import {
  canReadEngineeringPhoto,
  loadEngineeringPhoto,
} from "@/lib/engineering-photo-storage";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  };
  try {
    const user = await currentUser();
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const team = query.get("team");
    const row = query.get("row");
    if (
      !isEngineeringTeamId(team) ||
      !row ||
      !canReadEngineeringPhoto(
        (await storage.read()).engineeringSnapshots ?? [],
        user,
        team,
        row,
        id,
      )
    )
      throw new ApiError(404, "engineering.photoUnavailable");
    const image = await loadEngineeringPhoto(
      id,
      query.get("size") === "thumb" ? "thumb" : "full",
    );
    return new Response(new Uint8Array(image), {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  } catch (error) {
    return new Response(null, {
      headers,
      status: error instanceof ApiError ? error.status : 500,
    });
  }
}
