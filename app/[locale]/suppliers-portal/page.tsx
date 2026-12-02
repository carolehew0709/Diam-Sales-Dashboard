import { notFound, redirect } from "next/navigation";
import { ApiError, currentUser } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { canAccessSuppliersPortal } from "@/lib/permissions";
import { pagePath } from "@/lib/routes";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await currentUser().catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 401)
      redirect(pagePath(locale, "login"));
    throw error;
  });
  if (!canAccessSuppliersPortal(user)) notFound();
  return null;
}
