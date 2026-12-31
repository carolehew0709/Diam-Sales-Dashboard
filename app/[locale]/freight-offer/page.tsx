import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { FreightGuestForm } from "@/components/freight-guest-form";

// Only the public shell is static. The invitation and quote stay out of HTML.
export function generateStaticParams() {
  return [{ locale: "en" }, { locale: "zh-CN" }];
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <FreightGuestForm />;
}
