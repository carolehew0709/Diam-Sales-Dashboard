import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { isPipelineSection, pipelineSectionPath } from "@/lib/routes";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  if (!isLocale(locale) || !isPipelineSection(section)) notFound();
  if (section === "overview") redirect(pipelineSectionPath(locale, section));
  return null;
}
