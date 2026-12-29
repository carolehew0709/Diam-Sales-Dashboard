import { useState, useRef } from "react";
import {
  financeTeams,
  inChannel,
  type Channel,
  type FinanceView,
} from "@/lib/finance-comparison";
import { useI18n } from "./i18n-provider";
import { AttainmentBars } from "./attainment-bars";
import { GraphicCard } from "./graphic-card";
import { useWorkbookGroup } from "./use-workbook-group";
import { salesNumber } from "@/lib/chart-tooltip";
import styles from "./sales-trend-workspace.module.css";
export function FinanceTeamChart({
  source,
  budgets,
  initial = "all",
  exportOnly = false,
}: {
  source: NonNullable<FinanceView["source"]>;
  budgets: FinanceView["approvedTeamBudgets"];
  initial?: Channel;
  exportOnly?: boolean;
}) {
  const { tr, locale } = useI18n(),
    root = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [channel, setChannel] = useState(initial),
    [team, setTeam] = useState("");
  useWorkbookGroup(
    root,
    exportOnly
      ? null
      : () => (
          <FinanceTeamChart
            source={source}
            budgets={budgets}
            initial={channel}
            exportOnly
          />
        ),
  );
  const d = source.details,
    year = d.years[1];
  const raw = financeTeams(d, budgets, channel);
  const rows = raw.map((r) => ({
    ...r,
    name:
      r.name === "__unassigned__"
        ? tr("team.unassigned")
        : r.name || tr("graphics.total"),
  }));
  const options = {
    all: tr("filters.allSales"),
    external: tr("ar.external"),
    group: tr("ar.group"),
  };
  const note = [
    tr("finance.split"),
    channel === "all" && budgets.some((b) => b.year === year)
      ? tr("teamActual.approvedBudget")
      : tr("monthlyDetail.annualSourceBudget"),
    source.sourceFile,
    d.sourceSheet + "!" + d.sourceRange,
  ].join(" · ");
  const ytd = tr("graphics.ytdYear", { year });
  return (
    <div ref={root}>
      <GraphicCard
        title={tr("teamActual.budgetTitle")}
        context={[
          tr("regions.China"),
          source.month,
          options[channel],
          "kEUR",
        ].join(" · ")}
        note={note}
        summary={<small>{note}</small>}
        headerAction={
          !exportOnly && (
            <div className={styles.modes}>
              {(Object.keys(options) as Channel[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={channel === k}
                  onClick={() => setChannel(k)}
                >
                  {options[k]}
                </button>
              ))}
            </div>
          )
        }
        height={rows.length * 36 + 70}
        exportTable={{
          columns: [
            { label: tr("team.label") },
            { label: tr("graphics.annualBudget") + " (kEUR)" },
            { label: ytd + " (kEUR)" },
            { label: tr("monthlyAttainment.rate"), format: "0.00%" },
          ],
          rows: rows.map((r) => [r.name, r.plan, r.actual, r.rate]),
          summaryRows: [rows.length - 1],
        }}
      >
        <AttainmentBars
          rows={rows}
          actual="YTD"
          plan={tr("graphics.annualBudget")}
          onPick={
            exportOnly
              ? undefined
              : (n) => {
                  setTeam(raw[rows.findIndex((r) => r.name === n)].name);
                  dialog.current?.showModal();
                }
          }
        />
      </GraphicCard>
      {!exportOnly && (
        <dialog
          ref={dialog}
          style={{
            border: "1px solid #ddd5c6",
            borderRadius: 16,
            maxHeight: "78vh",
            maxWidth: "95vw",
            padding: 24,
          }}
        >
          <form method="dialog">
            <button className="apac-button" style={{ float: "right" }}>
              ×
            </button>
          </form>
          <h3>
            {team === "__unassigned__"
              ? tr("team.unassigned")
              : team || tr("graphics.total")}{" "}
            · {options[channel]} · kEUR
          </h3>
          <table className="bu-table">
            <thead>
              <tr>
                <th>{tr("common.customer")}</th>
                <th>{ytd}</th>
                <th>{tr("monthlyDetail.annualSourceBudget")}</th>
              </tr>
            </thead>
            <tbody>
              {d.rows
                .filter(
                  (r) =>
                    inChannel(r, channel) &&
                    (!team || (r.team || "__unassigned__") === team),
                )
                .map((r) => (
                  <tr key={r.sourceRow}>
                    <td>{r.name}</td>
                    <td>
                      {salesNumber(
                        r.finance?.[year]?.actual ?? null,
                        locale,
                        2,
                      )}
                    </td>
                    <td>
                      {salesNumber(
                        r.finance?.[year]?.budget ?? null,
                        locale,
                        2,
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </dialog>
      )}
    </div>
  );
}
