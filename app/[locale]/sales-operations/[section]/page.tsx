import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import {
  resolveSalesOperationSection,
  salesOperationSectionPath,
} from "@/lib/routes";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  if (!isLocale(locale)) notFound();
  const destination = resolveSalesOperationSection(section);
  if (!destination) notFound();
  if (destination === "overview")
    redirect(salesOperationSectionPath(locale, destination));
  return null;
}
