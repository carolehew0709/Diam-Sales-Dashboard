import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import {
  isSalesOperationSection,
  salesOperationSectionPath,
} from "@/lib/routes";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  if (!isLocale(locale) || !isSalesOperationSection(section)) notFound();
  if (section === "overview")
    redirect(salesOperationSectionPath(locale, section));
  return null;
}
