import { Badge } from "@workspace/ui/components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import catalog from "@site/src/_generated/webhook-events.json";

/**
 * The webhook event catalogue as the API validates subscriptions against it.
 * The JSON is written by the API's `bun run codegen`
 * (scripts/generate-openapi-spec.ts) from `src/events/domain-event-catalog.ts`,
 * so these tables cannot drift from what a webhook can subscribe to.
 */

type EventType = {
  type: string;
  description: string;
  viewCapability: string;
  subjectType: string;
  example: Record<string, unknown>;
};

type Category = {
  id: string;
  title: string;
  description: string;
  events: EventType[];
};

const categories = (catalog as { categories: Category[] }).categories;

/** How many event types there are, for prose. */
export function WebhookEventCount() {
  return (
    <>{categories.reduce((sum, category) => sum + category.events.length, 0)}</>
  );
}

/** Every category and its events, with what you need to see them and an example `data`. */
export function WebhookEventCatalog() {
  return (
    <div className="space-y-10">
      {categories.map((category) => (
        <section key={category.id} className="space-y-3">
          <h3 id={category.id} className="text-lg font-semibold">
            {category.title}{" "}
            <code className="text-sm font-normal">{category.id}.*</code>
          </h3>
          <p className="text-sm text-muted-foreground">
            {category.description}
          </p>
          <div className="overflow-x-auto rounded-[4px] border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>Needs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {category.events.map((event) => (
                  <TableRow key={event.type} id={event.type}>
                    <TableCell className="align-top">
                      <code className="whitespace-nowrap text-xs">
                        {event.type}
                      </code>
                    </TableCell>
                    <TableCell className="align-top text-sm">
                      {event.description}
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs text-muted-foreground">
                          Example <code>data</code>
                        </summary>
                        <pre className="mt-1 overflow-x-auto rounded-[4px] border border-border bg-muted/30 p-2 text-[11px]">
                          {JSON.stringify(event.example, null, 2)}
                        </pre>
                      </details>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge
                        variant="outline"
                        className="font-mono text-[11px]"
                      >
                        {event.viewCapability}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ))}
    </div>
  );
}
