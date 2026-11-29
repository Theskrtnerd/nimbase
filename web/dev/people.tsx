import { people } from "./fixtures";
import { PreviewShell } from "./preview-shell";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import {
  Table,
  TableHead,
  TableHeaderRow,
  TableCell,
  TableRow,
} from "../components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsPanel } from "../components/ui/tabs";
export default function People() {
  return (
    <PreviewShell
      title="People"
      active="People"
      action={<Button variant="primary">Invite</Button>}
    >
      <Tabs defaultValue="Members" className="px-6 pt-4 pb-6">
        <TabsList>
          {["Members", "Teams", "Guests"].map((t) => (
            <TabsTrigger key={t} value={t}>
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsPanel value="Members" className="pt-5">
          <Card>
            <Table className="table-fixed">
              <colgroup>
                <col className="w-66" />
                <col className="w-66" />
                <col />
                <col className="w-28" />
              </colgroup>
              <thead>
                <TableHeaderRow>
                  {["Name", "Email", "Teams", "Role"].map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableHeaderRow>
              </thead>
              <tbody>
                {people.map((p) => (
                  <TableRow key={p.email}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell className="text-ink-faint">{p.email}</TableCell>
                    <TableCell>{p.teams}</TableCell>
                    <TableCell>{p.role}</TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </Card>
        </TabsPanel>
      </Tabs>
    </PreviewShell>
  );
}
