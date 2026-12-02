"use client";

import { useI18n } from "@/components/i18n-provider";
import { suppliersRuntimePath } from "@/lib/suppliers-portal";
import styles from "./suppliers-portal.module.css";

export function SuppliersPortal() {
  const { tr } = useI18n();
  const title = tr("suppliers.title");
  return (
    <main className={styles.main}>
      <h1>{title}</h1>
      <iframe title={title} src={suppliersRuntimePath + "/admin"} />
    </main>
  );
}
