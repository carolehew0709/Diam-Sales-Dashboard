import { integerAxis } from "@/lib/chart-axis";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import { ChartMark } from "./chart-interaction";
import { useI18n } from "./i18n-provider";

export type AttainmentRow = {
  name: string;
  actual: number | null;
  plan: number | null;
  rate: number | null;
};
export function AttainmentBars({
  rows,
  actual,
  plan,
  onPick,
}: {
  rows: AttainmentRow[];
  actual: string;
  plan: string;
  onPick?: (name: string) => void;
}) {
  const { tr, locale } = useI18n();
  const axis = integerAxis(rows.flatMap((r) => [r.actual, r.plan]));
  const x = (v: number) => 155 + (350 * (v - axis.min)) / (axis.max - axis.min);
  const bottom = rows.length * 36 + 38;
  return (
    <g fontSize={12}>
      {axis.ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={30} y2={bottom} stroke="#e2ddd2" />
          <text x={x(v)} y={bottom + 17} textAnchor="middle">
            {salesNumber(v, locale)}
          </text>
        </g>
      ))}
      <text x={8} y={18}>
        kEUR
      </text>
      {[plan, actual, tr("monthlyAttainment.rate")].map((v, i) => (
        <text
          key={v}
          x={[590, 682, 790][i]}
          y={18}
          fill={["#916e32", "#375c76", "#333"][i]}
          textAnchor="end"
          fontWeight={600}
        >
          {v}
        </text>
      ))}
      {rows.map(({ name, actual: a, plan: p, rate }, i) => {
        const y = 48 + i * 36;
        const pct = salesNumber(rate, locale, 0, "percent");
        return (
          <ChartMark
            key={name}
            color="#456a84"
            onActivate={onPick ? () => onPick(name) : undefined}
            data={{
              title: name,
              rows: [
                { label: plan, value: chartAmount(p, locale) },
                { label: actual, value: chartAmount(a, locale) },
                { label: tr("monthlyAttainment.rate"), value: pct },
              ],
            }}
            hit={<rect x={0} y={y - 17} width={800} height={35} />}
          >
            <text x={8} y={y + 4} fontWeight={600}>
              {name}
            </text>
            {[p, a].map((v, j) => (
              <g key={j}>
                {v !== null && (
                  <rect
                    x={Math.min(x(0), x(v))}
                    y={y - (j ? 5 : 10)}
                    width={Math.abs(x(v) - x(0))}
                    height={j ? 10 : 20}
                    rx={3}
                    fill={j ? "#456a84" : "#e4d2ac"}
                  />
                )}
                <text x={j ? 682 : 590} y={y + 4} textAnchor="end">
                  {salesNumber(v, locale)}
                </text>
              </g>
            ))}
            <text x={790} y={y + 4} textAnchor="end" fontWeight={600}>
              {pct}
            </text>
          </ChartMark>
        );
      })}
    </g>
  );
}
