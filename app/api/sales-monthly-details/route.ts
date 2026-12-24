import { api, ApiError, currentUser } from "@/lib/auth";
import { canAccessModule } from "@/lib/permissions";
import { readReport } from "@/lib/report-reader";
import { filtersFrom } from "@/lib/dashboard";
import { customerMonthlyView } from "@/lib/customer-monthly";
export const dynamic="force-dynamic";
export async function GET(request:Request){return api(async()=>{
  const user=await currentUser();if(!canAccessModule(user,'overview'))throw new ApiError(403,'common.noAccess');
  return {ok:true,data:customerMonthlyView(await readReport("customers", user),user,filtersFrom(new URL(request.url)))};
});}
