import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { pipelineSectionPath, resolvePipelineSection } from "@/lib/routes";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  if (!isLocale(locale)) notFound();
  const destination = resolvePipelineSection(section);
  if (!destination) notFound();
  if (destination === "overview" || destination !== section)
    redirect(pipelineSectionPath(locale, destination));
  return null;
}
