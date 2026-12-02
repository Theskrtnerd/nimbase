import { Button } from "../components/ui/button";
import { useState } from "react";
import { Link } from "react-router";
import type { z } from "zod";
import { usage, workspaceUsage, skillList } from "../../shared/skills";
import { ago, useResource } from "../lib/api";
import {
  Table,
  TableHead,
  TableCell,
  TableRow,
  TableHeaderRow,
} from "../components/ui/table";
import { PageHeader } from "../components/page-header";
import { Select } from "../components/ui/select";
import { Card } from "../components/ui/card";

type Row = z.infer<typeof skillList>[number];
export function sortedUses<T extends Pick<Row, "uses">>(
  rows: T[],
  direction: number,
) {
  return direction
    ? [...rows].sort((a, b) => direction * ((a.uses ?? 0) - (b.uses ?? 0)))
    : rows;
}
export function UsesHeader({
  direction,
  change,
  label = "30d uses",
}: {
  direction: number;
  change: (direction: number) => void;
  label?: string;
}) {
  return (
    <TableHead
      className="text-right whitespace-nowrap"
      aria-sort={
        direction < 0 ? "descending" : direction > 0 ? "ascending" : "none"
      }
    >
      <Button variant="bare" onClick={() => change(direction === -1 ? 1 : -1)}>
        {label}
        {direction === 0 ? "" : direction < 0 ? " ↓" : " ↑"}
      </Button>
    </TableHead>
  );
}
export function UsageCells({ row }: { row: Pick<Row, "uses" | "lastUsed"> }) {
  return (
    <>
      <TableCell
        className={
          "text-right tabular-nums " + (row.uses ? "" : "text-ink-faint")
        }
      >
        {row.uses ?? 0}
      </TableCell>
      <TableCell className="text-ink-faint whitespace-nowrap">
        {row.lastUsed ? ago(row.lastUsed) : "Never"}
      </TableCell>
    </>
  );
}
const note = (
  <p className="text-caption text-ink-faint">
    Copies used from files on a laptop are not counted.
  </p>
);
function Breakdown({
  title,
  rows,
  limit,
}: {
  title: string;
  rows: z.infer<typeof usage>["byAgent"];
  limit?: number;
}) {
  const [all, expand] = useState(false);
  const max = rows.reduce((maximum, row) => Math.max(maximum, row.uses), 1);
  return (
    <section>
      <h3 className="text-label text-ink-faint mb-2">{title}</h3>
      {rows.slice(0, all ? undefined : limit).map((r, i) => (
        <div
          key={i}
          className="grid grid-cols-[1fr_1fr_3rem] items-center gap-2 py-1"
        >
          <span>{r.name}</span>
          <span className="bg-sub h-1.5 rounded">
            <span
              className="bg-ink-faint block h-full rounded"
              style={{ width: (r.uses / max) * 100 + "%" }}
            />
          </span>
          <span className="text-right tabular-nums">{r.uses}</span>
        </div>
      ))}
      {limit && rows.length > limit && (
        <Button variant="bare" onClick={() => expand(!all)}>
          {all ? "Show less" : "All " + rows.length + " people"}
        </Button>
      )}
    </section>
  );
}
function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <strong className="text-title font-semibold tabular-nums">{value}</strong>
      <div className="text-label text-ink-faint">{label}</div>
    </div>
  );
}
export function SkillUsage({ data }: { data: z.infer<typeof usage> }) {
  return (
    <section className="mt-8 grid gap-4">
      <h2 className="text-label text-ink-faint flex justify-between">
        Usage <span>Last 30 days</span>
      </h2>
      <div className="flex gap-6">
        <Stat label="Uses" value={data.total} />
        <Stat
          label="Last used"
          value={data.lastUsed ? ago(data.lastUsed) : "Never"}
        />
      </div>
      {data.byAgent.length > 0 && (
        <Breakdown title="By agent" rows={data.byAgent} />
      )}{" "}
      {!!data.byPerson?.length && (
        <Breakdown title="By person" rows={data.byPerson} />
      )}{" "}
      {note}
    </section>
  );
}
function UsageTable({
  rows,
  title,
  unused = false,
}: {
  rows: Row[];
  title: string;
  unused?: boolean;
}) {
  const [direction, sort] = useState(-1);
  return (
    <section>
      <h2 className="text-ink-faint mb-2 flex justify-between">
        {title}
        {unused && (
          <span>
            {rows.length} {rows.length === 1 ? "skill" : "skills"}
          </span>
        )}
      </h2>
      <Card className="overflow-x-auto">
        <Table className="min-w-128 table-fixed">
          <colgroup>
            <col className="w-1/4" />
            <col />
            <col className="w-17" />
            <col className="w-18" />
            <col className="w-24" />
          </colgroup>
          <thead className={unused ? "sr-only" : ""}>
            <TableHeaderRow>
              {["Name", "Description", "Version"].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
              {unused ? (
                <TableHead>Uses</TableHead>
              ) : (
                <UsesHeader direction={direction} change={sort} label="Uses" />
              )}
              <TableHead>Last used</TableHead>
            </TableHeaderRow>
          </thead>
          <tbody>
            {sortedUses(rows, direction).map((r) => (
              <TableRow key={r.name}>
                <TableCell className="truncate font-mono">
                  <Link to={"/skills/" + r.name}>{r.name}</Link>
                </TableCell>
                <TableCell className="truncate">{r.description}</TableCell>
                <TableCell>v{r.version}</TableCell>
                <UsageCells row={r} />
              </TableRow>
            ))}
          </tbody>
        </Table>
      </Card>
    </section>
  );
}
export function Usage() {
  const [days, setDays] = useState("30");
  const { data, error } = useResource("usage?window=" + days, workspaceUsage);
  return (
    <>
      <PageHeader
        actions={
          <Select
            aria-label="Time window"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          >
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                Last {d} days
              </option>
            ))}
          </Select>
        }
      >
        Usage
      </PageHeader>
      <div className="p-6">
        {error ||
          (data &&
            (!data.lastUsed ? (
              <Card className="grid h-60 place-content-center text-center">
                <h2>No uses yet</h2>
                <p className="text-ink-faint">
                  Uses show here once a connected agent uses a skill.
                </p>
              </Card>
            ) : (
              <>
                <div className="mb-8 flex flex-wrap items-end gap-6">
                  <Stat label="Uses" value={data.total} />
                  <Stat
                    label="Skills used"
                    value={data.skillsUsed + " of " + data.visibleSkills}
                  />
                  {data.people !== undefined && (
                    <Stat label="People" value={data.people} />
                  )}
                  <div
                    className="flex h-16 min-w-40 flex-1 items-end gap-px"
                    aria-label="Daily uses"
                  >
                    {data.days.map((d) => (
                      <span
                        key={d.day}
                        title={d.day + " · " + d.uses}
                        className="bg-deep flex-1"
                        style={{
                          height:
                            (100 * d.uses) /
                              Math.max(1, ...data.days.map((d) => d.uses)) +
                            "%",
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(12rem,1fr)]">
                  <div className="grid min-w-0 content-start gap-6">
                    <UsageTable title="Top skills" rows={data.topSkills} />
                    <UsageTable title="Unused" rows={data.unused} unused />
                  </div>
                  <aside className="grid content-start gap-6">
                    <Breakdown title="By agent" rows={data.byAgent} />
                    {data.byPerson && (
                      <Breakdown
                        title="By person"
                        rows={data.byPerson}
                        limit={4}
                      />
                    )}{" "}
                    {note}
                  </aside>
                </div>
              </>
            )))}
      </div>
    </>
  );
}
