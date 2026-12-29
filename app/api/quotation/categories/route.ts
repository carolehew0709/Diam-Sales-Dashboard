import { api, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { canAccessModule } from "@/lib/permissions";
import { getCategoryRules, saveCategoryRules } from "@/lib/quotation-category-storage";
import { appendCategoryRule } from "@/lib/quotation-parts";
import { storageStatus } from "@/lib/storage";

export const dynamic = "force-dynamic";

async function quotationUser() {
  const user = await currentUser();
  if (!canAccessModule(user, "quotation") || user.systemIdentity) throw new ApiError(403, "No quotation access");
  return user.id;
}

export function GET() {
  return api(async () => {
    await quotationUser();
    return getCategoryRules();
  });
}

export function POST(request: Request) {
  return api(async () => {
    sameOrigin(request);
    const userId = await quotationUser();
    if (!storageStatus().writable) throw new ApiError(503, "Quotation storage unavailable");
    if (Number(request.headers.get("content-length")) > 256 * 1024) throw new ApiError(413, "Too many rules");
    const data = await request.json().catch(() => null);
    const config = await getCategoryRules();
    if (config.revision !== data?.revision) throw new ApiError(409, "Quotation categories changed");
    const rules = appendCategoryRule(config.rules, data.addition);
    if (!rules) throw new ApiError(400, "Invalid quotation category");
    const result = await saveCategoryRules(userId, config.revision, rules);
    if (!result) throw new ApiError(409, "Quotation categories changed");
    return result;
  });
}
