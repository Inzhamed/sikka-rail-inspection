import { landing } from "@/content/landing";
import type { Scores } from "@/content/scores";

/**
 * 2025 against 2026. On a phone the topic goes above its two values, so nothing scrolls sideways. That changes `display`,
 * which makes some browsers forget that this is a table, so the roles are written out.
 */
export function Comparison({ scores }: { scores: Scores }) {
  const { title, columns, rows } = landing.comparison;
  const row = "grid grid-cols-2 gap-x-4 border-t py-3 md:table-row md:py-0";
  const cell = "text-left align-top font-normal md:border-t md:py-3 md:pr-6";
  return (
    <table role="table" aria-label={title} className="block w-full border-b md:table">
      <colgroup className="hidden md:table-column-group">
        <col className="w-1/5" />
        <col className="w-2/5" />
        <col className="w-2/5" />
      </colgroup>
      <thead role="rowgroup" className="block md:table-header-group">
        <tr role="row" className="grid grid-cols-2 gap-x-4 pb-3 md:table-row">
          <th role="columnheader" scope="col" className="sr-only md:not-sr-only">
            <span className="sr-only">{columns.topic}</span>
          </th>
          <th role="columnheader" scope="col" className="text-left font-semibold md:pb-3 md:pr-6">
            {columns.old}
          </th>
          <th role="columnheader" scope="col" className="text-left font-semibold md:pb-3">
            {columns.new}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="block md:table-row-group">
        {rows(scores).map(({ topic, old, new: rebuilt }) => (
          <tr key={topic} role="row" className={row}>
            <th role="rowheader" scope="row" className={`${cell} col-span-2 text-muted-foreground`}>
              {topic}
            </th>
            <td role="cell" className={`${cell} text-muted-foreground md:text-foreground`}>
              {old}
            </td>
            <td role="cell" className={cell}>
              {rebuilt}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
