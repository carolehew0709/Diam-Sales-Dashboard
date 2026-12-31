import "./globals.css";
import "./experience.css";
import { WriteFeedback } from "@/components/write-feedback";
import { DashboardEntry } from "@/components/dashboard-entry";
import { I18nProvider } from "@/components/i18n-provider";
import { reloadScrollResetScript } from "@/lib/reload-scroll";
import { startupRecoveryScript } from "@/lib/startup-recovery";
export const metadata = {
  title: "DIAM APAC",
  description: "APAC sales performance and China entity reporting",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: startupRecoveryScript }} />
        <script dangerouslySetInnerHTML={{ __html: reloadScrollResetScript }} />
      </head>
      <body>
        <I18nProvider><WriteFeedback /><DashboardEntry />{children}</I18nProvider>
      </body>
    </html>
  );
}
