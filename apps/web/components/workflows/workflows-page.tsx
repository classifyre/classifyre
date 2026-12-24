"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Workflow } from "lucide-react";
import { api, type WorkflowDto } from "@workspace/api-client";
import {
  Button,
  EmptyState,
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@workspace/ui/components";
import { DataTableFooter } from "@/components/data-table-footer";
import { PageHeading } from "@/components/page-title";
import { SearchInput } from "@/components/search-input";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { useUrlParams } from "@/lib/url-filters";
import {
  defaultWorkflowOrder,
  isWorkflowQueryNarrowed,
  LAST_RUN_FILTERS,
  listWorkflows,
  readWorkflowQuery,
  WORKFLOW_PAGE_SIZES,
  type WorkflowSort,
} from "@/lib/workflow-list";
import { LoadFailed } from "@/components/load-failed";
import { WorkflowsTable } from "./workflows-table";

const ALL = "all";
const CONTROL = "h-9 rounded-[4px] border-2 border-border";

/** `/workflows`: code that builds tables from the tables you may read. */
export function WorkflowsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const canManage = useCan("workflow.manage");
  const [workflows, setWorkflows] = React.useState<WorkflowDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setError(null);
    api.workflows
      .workflowsControllerList()
      .then((rows) => alive && setWorkflows(rows))
      .catch(async (cause) => {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.loadFailed"),
        );
        if (alive) setError(why);
      });
    return () => {
      alive = false;
    };
  }, [t, attempt]);

  return (
    <div className="space-y-5" data-testid="workflows-page">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-3">
            <Workflow className="size-7 shrink-0" aria-hidden />
            <PageHeading>{t("workflows.title")}</PageHeading>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("workflows.subtitle")}
          </p>
        </div>
        {canManage && Boolean(workflows?.length) && (
          <Button
            size="sm"
            className="rounded-[4px]"
            asChild
            data-testid="workflow-new"
          >
            <Link href={href("/workflows/new")}>
              <Plus className="mr-1.5 size-4" aria-hidden />
              {t("workflows.new")}
            </Link>
          </Button>
        )}
      </div>

      {error ? (
        <LoadFailed
          message={error}
          onRetry={() => setAttempt((count) => count + 1)}
        />
      ) : !workflows ? (
        <Skeleton className="h-64 w-full" data-testid="workflows-loading" />
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title={t("workflows.empty.title")}
          description={t("workflows.empty.description")}
          action={
            canManage
              ? {
                  label: t("workflows.new"),
                  onClick: () => router.push(href("/workflows/new")),
                  testId: "workflow-new-empty",
                }
              : undefined
          }
        />
      ) : (
        <WorkflowList workflows={workflows} />
      )}
    </div>
  );
}

/** Search, filters, order and page are in the address, so a link opens the same list. */
function WorkflowList({ workflows }: { workflows: WorkflowDto[] }) {
  const { t } = useTranslation();
  const { searchParams, setParams } = useUrlParams();
  /** Another question, or another order of its answer, starts on page one. */
  const ask = React.useCallback(
    (updates: Parameters<typeof setParams>[0]) =>
      setParams({ ...updates, page: null }),
    [setParams],
  );
  const query = React.useMemo(
    () => readWorkflowQuery(searchParams),
    [searchParams],
  );
  const [search, setSearch] = React.useState(query.search);

  // Typing narrows at once; the address follows when it pauses.
  React.useEffect(() => {
    if (search === query.search) return;
    const timer = setTimeout(() => ask({ q: search || null }), 300);
    return () => clearTimeout(timer);
  }, [search, query.search, ask]);

  // Back and forward change the address without the box.
  const asked = React.useRef(query.search);
  React.useEffect(() => {
    if (asked.current === query.search) return;
    asked.current = query.search;
    setSearch(query.search);
  }, [query.search]);

  const shown = React.useMemo(
    () => listWorkflows(workflows, { ...query, search }),
    [workflows, query, search],
  );
  const owners = React.useMemo(
    () =>
      [
        ...new Map(
          workflows.map(({ owner, mine }) => [owner.ref, { ...owner, mine }]),
        ).values(),
      ].sort(
        (a, b) =>
          Number(b.mine) - Number(a.mine) ||
          a.displayName.localeCompare(b.displayName),
      ),
    [workflows],
  );

  const { pageSize } = query;
  const totalPages = Math.max(1, Math.ceil(shown.length / pageSize));
  // What was just typed is not in the address yet.
  const page = search === query.search ? query.page : 1;
  const current = Math.min(page, totalPages);

  const onSort = (sort: WorkflowSort) => {
    const order =
      sort !== query.sort
        ? defaultWorkflowOrder(sort)
        : query.order === "asc"
          ? "desc"
          : "asc";
    ask({
      sort: sort === "updated" ? null : sort,
      order: order === defaultWorkflowOrder(sort) ? null : order,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t("workflows.search")}
          className="min-w-[240px] flex-[1.6]"
        />
        <MultiSelect
          values={query.lastRun}
          onValuesChange={(status) => ask({ status })}
        >
          <MultiSelectTrigger
            className={`${CONTROL} w-[180px]`}
            data-testid="workflow-filter-status"
          >
            <MultiSelectValue placeholder={t("workflows.list.lastRun")} />
          </MultiSelectTrigger>
          <MultiSelectContent search={false}>
            <MultiSelectGroup>
              {LAST_RUN_FILTERS.map((status) => (
                <MultiSelectItem key={status} value={status}>
                  {status === "NEVER"
                    ? t("workflows.never")
                    : t(`workflows.status.${status}`)}
                </MultiSelectItem>
              ))}
            </MultiSelectGroup>
          </MultiSelectContent>
        </MultiSelect>
        <Select
          value={query.schedule ?? ALL}
          onValueChange={(next) =>
            ask({ schedule: next === ALL ? null : next })
          }
        >
          <SelectTrigger
            className={`${CONTROL} w-[170px]`}
            aria-label={t("workflows.list.schedule")}
            data-testid="workflow-filter-schedule"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("workflows.filters.anySchedule")}
            </SelectItem>
            <SelectItem value="scheduled">
              {t("workflows.filters.scheduled")}
            </SelectItem>
            <SelectItem value="manual">{t("workflows.manual")}</SelectItem>
          </SelectContent>
        </Select>
        <MultiSelect
          values={query.owners}
          onValuesChange={(owner) => ask({ owner })}
        >
          <MultiSelectTrigger
            className={`${CONTROL} w-[180px]`}
            data-testid="workflow-filter-owner"
          >
            <MultiSelectValue placeholder={t("workflows.list.owner")} />
          </MultiSelectTrigger>
          <MultiSelectContent
            search={{
              placeholder: t("workflows.filters.searchOwners"),
              emptyMessage: t("workflows.filters.noOwners"),
            }}
          >
            <MultiSelectGroup>
              {owners.map((owner) => (
                <MultiSelectItem
                  key={owner.ref}
                  value={owner.ref}
                  keywords={[owner.displayName]}
                >
                  {owner.mine ? t("workflows.you") : owner.displayName}
                </MultiSelectItem>
              ))}
            </MultiSelectGroup>
          </MultiSelectContent>
        </MultiSelect>
        {isWorkflowQueryNarrowed({ ...query, search }) && (
          <Button
            size="sm"
            variant="ghost"
            className="h-9"
            onClick={() => {
              setSearch("");
              ask({ q: null, status: null, schedule: null, owner: null });
            }}
            data-testid="workflow-filter-clear"
          >
            {t("workflows.filters.clear")}
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title={t("workflows.noMatch")}
          description={t("workflows.noMatchHint")}
        />
      ) : (
        <WorkflowsTable
          workflows={shown.slice((current - 1) * pageSize, current * pageSize)}
          sort={query.sort}
          order={query.order}
          onSort={onSort}
        />
      )}
      <DataTableFooter
        page={current}
        totalPages={totalPages}
        total={shown.length}
        pageSize={String(pageSize)}
        pageSizeOptions={WORKFLOW_PAGE_SIZES}
        onPageChange={(next) =>
          setParams({ page: next === 1 ? null : String(next) })
        }
        onPageSizeChange={(next) =>
          ask({
            pageSize: next === String(WORKFLOW_PAGE_SIZES[0]) ? null : next,
          })
        }
        totalLabel={shown.length.toLocaleString()}
        emptyLabel="0"
      />
    </div>
  );
}
