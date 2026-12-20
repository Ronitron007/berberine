import { clsx } from "clsx";

// berberine `kit_components.base`: a grid of numbers as shades of one colour, such as activity by day and hour. It is
// plain markup: UI SDK has no control for it, and it loads no chart library. It is a real table, so a screen reader reads
// each number with its row and its column, and a pointer on a cell shows the same words.

export interface HeatmapProps {
  /** What the grid shows, such as "Commits by day and hour". It is the caption of the table. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** The name of each row, from the top. */
  rows: readonly string[];
  /** The name of each column, from the left. */
  columns: readonly string[];
  /** One list for each row, with one number for each column. `null` is a cell with no value. */
  values: readonly (readonly (number | null)[])[];
  /** A short unit after each number, such as "commits". */
  unit?: string;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/** The share of the colour in the palest cell that has a value, in percent. The darkest cell has all of it. */
const LIGHTEST = 12;

/** The shade of a value between the smallest and the largest value of the grid. One hue, light to dark. */
function shade(value: number, low: number, high: number): string {
  const share = high === low ? 1 : (value - low) / (high - low);
  const percent = Math.round(LIGHTEST + share * (100 - LIGHTEST));
  return `color-mix(in oklab, var(--chart-1) ${String(percent)}%, var(--card))`;
}

/** The words of a cell: its row, its column, and its value. */
const words = (row: string, column: string, value: number | null, unit: string | undefined) =>
  `${row}, ${column}: ${value === null ? "no value" : unit === undefined ? String(value) : `${String(value)} ${unit}`}`;

/**
 * A grid of numbers as shades of one colour, such as activity by day and hour.
 * @match-words heatmap, heat map, activity grid, contribution grid
 * @match-none no tag, role, or type marks a heatmap; it is a table or a grid of divs with colours.
 * @program Heatmap
 */
function Heatmap({ label, hideLabel = false, rows, columns, values, unit, className }: HeatmapProps) {
  const known = values.flatMap((line) => line.filter((value): value is number => typeof value === "number" && Number.isFinite(value)));
  const low = known.length === 0 ? 0 : Math.min(...known);
  const high = known.length === 0 ? 0 : Math.max(...known);
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1.5", className)} data-brne="heatmap">
      <div className="min-w-0 overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-[10px] leading-3 text-muted-foreground">
          <caption className={hideLabel ? "sr-only" : "pb-1 text-start text-[11px]"}>{label}</caption>
          <thead>
            <tr>
              <td />
              {columns.map((column, c) => <th key={c} scope="col" className="px-0.5 text-center font-normal">{column}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th scope="row" className="pe-1 text-end font-normal whitespace-nowrap">{row}</th>
                {columns.map((column, c) => {
                  const found = values[r]?.[c];
                  const value = typeof found === "number" && Number.isFinite(found) ? found : null;
                  return (
                    <td key={c} title={words(row, column, value, unit)}
                      className={clsx("size-4 min-w-4 rounded-xs p-0", value === null && "border border-dashed border-border")}
                      style={value === null ? undefined : { backgroundColor: shade(value, low, high) }} data-brne="heatmap-cell">
                      <span className="sr-only">{value === null ? "no value" : String(value)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {known.length === 0 ? null : (
        <div aria-hidden="true" className="flex items-center gap-1 text-[10px] text-muted-foreground tabular-nums" data-brne="heatmap-key">
          <span>{String(low)}</span>
          {[0, 0.25, 0.5, 0.75, 1].map((share) => <span key={share} className="size-2.5 rounded-xs" style={{ backgroundColor: shade(low + share * (high - low), low, high) }} />)}
          <span>{unit === undefined ? String(high) : `${String(high)} ${unit}`}</span>
        </div>
      )}
    </div>
  );
}

export { Heatmap };
