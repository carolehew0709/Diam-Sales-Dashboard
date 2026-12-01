"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Globe2,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";
import { pagePath, type Page } from "@/lib/routes";

const heroBars = [36, 51, 43, 67, 61, 85, 100];

export function WorkspaceLanding({
  name,
  title,
  description,
  icon: Icon = BarChart3,
  sectionTitle = "home.modules",
  children,
}: {
  name: string;
  title: MessageKey;
  description: MessageKey;
  icon?: LucideIcon;
  sectionTitle?: MessageKey;
  children: ReactNode;
}) {
  const { tr } = useI18n();
  return (
    <main className="workspace-home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <p className="home-eyebrow">
            <span />
            {tr("home.workspace")}
          </p>
          <p className="home-welcome">{tr("home.welcome", { name })}</p>
          <h1 id="home-title">
            {tr(title)}
            <br />
            <span>{tr("home.headline")}</span>
          </h1>
          <p className="home-intro">{tr(description)}</p>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <div className="home-orbit home-orbit-outer" />
          <div className="home-orbit home-orbit-inner" />
          <div className="home-art-grid" />
          <div className="home-art-panel">
            <div className="home-art-top">
              <Icon size={22} />
              <span />
              <ArrowUpRight size={22} />
            </div>
            <div className="home-art-bars">
              {heroBars.map((height) => (
                <i key={height} style={{ height: `${height}%` }} />
              ))}
            </div>
            <div className="home-art-baseline" />
          </div>
          <div className="home-art-badge">
            <TrendingUp size={27} />
          </div>
        </div>
        <div className="home-hero-caption">
          <Globe2 size={14} aria-hidden="true" />
          <span>{tr("home.regionalWorkspace")}</span>
        </div>
      </section>

      <section className="home-modules" aria-labelledby="home-modules-title">
        <div className="home-section-heading">
          <div>
            <p className="home-eyebrow">{tr("home.explore")}</p>
            <h2 id="home-modules-title">{tr(sectionTitle)}</h2>
          </div>
          <p>{tr("home.chooseModule")}</p>
        </div>
        <nav className="home-module-grid" aria-labelledby="home-modules-title">
          {children}
        </nav>
      </section>
      <footer className="home-footer">
        <span>{tr("home.footerBrand")}</span>
        <span>{tr("home.footerNote")}</span>
      </footer>
    </main>
  );
}

export function WorkspaceCard({
  page,
  title,
  description,
  icon: Icon,
  tag,
  features,
  action,
}: {
  page: Page;
  title: MessageKey;
  description?: MessageKey;
  icon: LucideIcon;
  tag?: MessageKey;
  features?: readonly { label: MessageKey; icon?: LucideIcon }[];
  action: MessageKey;
}) {
  const { tr, locale } = useI18n();
  const titleId = `home-${page}-title`;
  const descriptionId = description ? `home-${page}-description` : undefined;
  const actionId = `home-${page}-action`;
  return (
    <Link
      className="home-module-card"
      href={pagePath(locale, page)}
      aria-labelledby={titleId}
      aria-describedby={descriptionId ?? actionId}
    >
      <div className="home-card-top">
        <span className="home-module-icon">
          <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
        </span>
        {tag ? <span className="home-module-tag">{tr(tag)}</span> : null}
        <ArrowUpRight
          className="home-card-arrow"
          size={23}
          aria-hidden="true"
        />
      </div>
      <h3 id={titleId}>{tr(title)}</h3>
      {description ? <p id={descriptionId}>{tr(description)}</p> : null}
      {features ? (
        <div className="home-module-features">
          {features.map(({ label, icon: FeatureIcon }) => (
            <span key={label}>
              {FeatureIcon ? (
                <FeatureIcon size={15} aria-hidden="true" />
              ) : null}
              {tr(label)}
            </span>
          ))}
        </div>
      ) : null}
      <div className="home-card-footer">
        <span id={actionId}>{tr(action)}</span>
        <span className="home-card-action">
          <ArrowRight size={19} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
