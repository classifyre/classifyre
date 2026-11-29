"use client";

import type { ReactNode } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { JsonValue } from "@workspace/ui/components/json-value";
import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

// Normalized metadata keys → i18n display labels. Source-specific keys not
// listed here fall back to a humanized version of the snake_case key.
const METADATA_KEY_TO_I18N: Record<string, TranslationKey> = {
  size_bytes: "assets.detail.assetMetadata.keys.size_bytes",
  row_count: "assets.detail.assetMetadata.keys.row_count",
  column_count: "assets.detail.assetMetadata.keys.column_count",
  column_names: "assets.detail.assetMetadata.keys.column_names",
  page_count: "assets.detail.assetMetadata.keys.page_count",
  mime_type: "assets.detail.assetMetadata.keys.mime_type",
  encoding: "assets.detail.assetMetadata.keys.encoding",
  author: "assets.detail.assetMetadata.keys.author",
  status: "assets.detail.assetMetadata.keys.status",
  tags: "assets.detail.assetMetadata.keys.tags",
  image_width: "assets.detail.assetMetadata.keys.image_width",
  image_height: "assets.detail.assetMetadata.keys.image_height",
  parse_error: "assets.detail.assetMetadata.keys.parse_error",
  message_id: "assets.detail.assetMetadata.keys.message_id",
  subject: "assets.detail.assetMetadata.keys.subject",
  from_address: "assets.detail.assetMetadata.keys.from_address",
  to_addresses: "assets.detail.assetMetadata.keys.to_addresses",
  cc_addresses: "assets.detail.assetMetadata.keys.cc_addresses",
  sender_domain: "assets.detail.assetMetadata.keys.sender_domain",
  reply_to: "assets.detail.assetMetadata.keys.reply_to",
  in_reply_to: "assets.detail.assetMetadata.keys.in_reply_to",
  references: "assets.detail.assetMetadata.keys.references",
  has_html: "assets.detail.assetMetadata.keys.has_html",
  attachment_count: "assets.detail.assetMetadata.keys.attachment_count",
  folder: "assets.detail.assetMetadata.keys.folder",
  spf: "assets.detail.assetMetadata.keys.spf",
  dkim: "assets.detail.assetMetadata.keys.dkim",
  dmarc: "assets.detail.assetMetadata.keys.dmarc",
  filename: "assets.detail.assetMetadata.keys.filename",
  parent_email_hash: "assets.detail.assetMetadata.keys.parent_email_hash",
  sha256: "assets.detail.assetMetadata.keys.sha256",
  is_inline: "assets.detail.assetMetadata.keys.is_inline",
  content_id: "assets.detail.assetMetadata.keys.content_id",
  video_id: "assets.detail.assetMetadata.keys.video_id",
  channel_id: "assets.detail.assetMetadata.keys.channel_id",
  channel_name: "assets.detail.assetMetadata.keys.channel_name",
  duration_seconds: "assets.detail.assetMetadata.keys.duration_seconds",
  view_count: "assets.detail.assetMetadata.keys.view_count",
  like_count: "assets.detail.assetMetadata.keys.like_count",
  upload_date: "assets.detail.assetMetadata.keys.upload_date",
  transcript_available: "assets.detail.assetMetadata.keys.transcript_available",
  transcript_language: "assets.detail.assetMetadata.keys.transcript_language",
  transcript_is_generated:
    "assets.detail.assetMetadata.keys.transcript_is_generated",
  caption_tracks: "assets.detail.assetMetadata.keys.caption_tracks",
  repo_id: "assets.detail.assetMetadata.keys.repo_id",
  repo_type: "assets.detail.assetMetadata.keys.repo_type",
  revision: "assets.detail.assetMetadata.keys.revision",
  blob_id: "assets.detail.assetMetadata.keys.blob_id",
  lfs_sha256: "assets.detail.assetMetadata.keys.lfs_sha256",
  repository_url: "assets.detail.assetMetadata.keys.repository_url",
  branch: "assets.detail.assetMetadata.keys.branch",
  commit_sha: "assets.detail.assetMetadata.keys.commit_sha",
  size_known: "assets.detail.assetMetadata.keys.size_known",
  lfs_pointer: "assets.detail.assetMetadata.keys.lfs_pointer",
  web_url: "assets.detail.assetMetadata.keys.web_url",
  submission_id: "assets.detail.assetMetadata.keys.submission_id",
  subreddit: "assets.detail.assetMetadata.keys.subreddit",
  title: "assets.detail.assetMetadata.keys.title",
  score: "assets.detail.assetMetadata.keys.score",
  upvote_ratio: "assets.detail.assetMetadata.keys.upvote_ratio",
  num_comments: "assets.detail.assetMetadata.keys.num_comments",
  flair: "assets.detail.assetMetadata.keys.flair",
  is_self: "assets.detail.assetMetadata.keys.is_self",
  over_18: "assets.detail.assetMetadata.keys.over_18",
  spoiler: "assets.detail.assetMetadata.keys.spoiler",
  stickied: "assets.detail.assetMetadata.keys.stickied",
  locked: "assets.detail.assetMetadata.keys.locked",
  domain: "assets.detail.assetMetadata.keys.domain",
  outbound_url: "assets.detail.assetMetadata.keys.outbound_url",
  listing: "assets.detail.assetMetadata.keys.listing",
  links_count: "assets.detail.assetMetadata.keys.links_count",
  comment_id: "assets.detail.assetMetadata.keys.comment_id",
  parent_fullname: "assets.detail.assetMetadata.keys.parent_fullname",
  parent_hash: "assets.detail.assetMetadata.keys.parent_hash",
  depth: "assets.detail.assetMetadata.keys.depth",
  is_submitter: "assets.detail.assetMetadata.keys.is_submitter",
  reply_count: "assets.detail.assetMetadata.keys.reply_count",
  file_name: "assets.detail.assetMetadata.keys.file_name",
  source_url: "assets.detail.assetMetadata.keys.source_url",
  gallery_index: "assets.detail.assetMetadata.keys.gallery_index",
  video_url: "assets.detail.assetMetadata.keys.video_url",
  provider: "assets.detail.assetMetadata.keys.provider",
  transcript_source: "assets.detail.assetMetadata.keys.transcript_source",
  container_type: "assets.detail.assetMetadata.keys.container_type",
  source_system: "assets.detail.assetMetadata.keys.source_system",
  format: "assets.detail.assetMetadata.keys.format",
  object_name: "assets.detail.assetMetadata.keys.object_name",
  entity_set_name: "assets.detail.assetMetadata.keys.entity_set_name",
  parent_object: "assets.detail.assetMetadata.keys.parent_object",
  is_custom: "assets.detail.assetMetadata.keys.is_custom",
  primary_key: "assets.detail.assetMetadata.keys.primary_key",
  api_version: "assets.detail.assetMetadata.keys.api_version",
  portal_id: "assets.detail.assetMetadata.keys.portal_id",
  workspace_slug: "assets.detail.assetMetadata.keys.workspace_slug",
  object_type_id: "assets.detail.assetMetadata.keys.object_type_id",
  report_id: "assets.detail.assetMetadata.keys.report_id",
  report_name: "assets.detail.assetMetadata.keys.report_name",
  report_type: "assets.detail.assetMetadata.keys.report_type",
  report_format: "assets.detail.assetMetadata.keys.report_format",
  dashboard_id: "assets.detail.assetMetadata.keys.dashboard_id",
  dashboard_name: "assets.detail.assetMetadata.keys.dashboard_name",
  list_id: "assets.detail.assetMetadata.keys.list_id",
  list_name: "assets.detail.assetMetadata.keys.list_name",
  view_id: "assets.detail.assetMetadata.keys.view_id",
  view_name: "assets.detail.assetMetadata.keys.view_name",
  processing_type: "assets.detail.assetMetadata.keys.processing_type",
};

// Keys that carry a human-readable byte size and should be formatted as such.
const SIZE_KEYS = new Set(["size_bytes"]);

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return String(bytes);
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

function renderValue(key: string, value: unknown): ReactNode {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">—</span>;
  }
  // Bytes are the one key family with a domain-specific format; everything
  // else — including every array and nested object — goes through the shared
  // JSON renderer so it stays readable instead of collapsing to
  // "[object Object]".
  if (typeof value === "number" && SIZE_KEYS.has(key)) {
    return <span className="tabular-nums">{formatBytes(value)}</span>;
  }
  return <JsonValue value={value} copyable />;
}

type Props = {
  /** The Overview's columns card already shows them (GOV §5.7). */
  hideColumns?: boolean;
  metadata: Record<string, unknown> | null | undefined;
};

type Column = { name: string; type: string };

// The `columns: [{ name, type }]` array (DB tables, parquet, Notion data sources).
function asColumns(value: unknown): Column[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const columns: Column[] = [];
  for (const entry of value) {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>;
      if (typeof record.name === "string") {
        columns.push({
          name: record.name,
          type: typeof record.type === "string" ? record.type : "",
        });
      }
    }
  }
  return columns.length > 0 ? columns : null;
}

export function AssetMetadataCard({ metadata, hideColumns }: Props) {
  const { t } = useTranslation();

  if (!metadata || typeof metadata !== "object") return null;

  const columns = asColumns(metadata["columns"]);
  // Set by a connector that recorded the asset without extracting its content
  // (Asset(extract=False)). Shown as a statement, not as one property among
  // many: without it the missing text reads as a failed fetch.
  const reference =
    typeof metadata["content_reference"] === "string" &&
    metadata["content_reference"].trim()
      ? metadata["content_reference"].trim()
      : null;

  const entries = Object.entries(metadata).filter(([key, value]) => {
    // Rendered separately as a column schema table.
    if (key === "columns") return false;
    if (key === "content_reference") return false;
    return (
      value !== null &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0)
    );
  });

  if (entries.length === 0 && !columns && !reference) return null;

  function formatKey(key: string): string {
    const i18nKey = METADATA_KEY_TO_I18N[key];
    if (i18nKey) return t(i18nKey);
    return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{t("assets.detail.assetMetadata.title")}</CardTitle>
        <CardDescription>
          {t("assets.detail.assetMetadata.desc")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {reference && (
          <div
            className="flex flex-wrap items-start gap-2 rounded-[4px] border border-border/40 px-3 py-2 text-sm"
            data-testid="asset-content-reference"
          >
            <ToneBadge tone="neutral">
              {t("assets.detail.assetMetadata.reference.badge")}
            </ToneBadge>
            <span className="min-w-0 flex-1 text-muted-foreground">
              {t("assets.detail.assetMetadata.reference.hint", {
                reason: reference,
              })}
            </span>
          </div>
        )}
        {entries.length > 0 && (
          <dl className="grid gap-2">
            {entries.map(([key, value]) => {
              const isError = key === "parse_error";
              return (
                <div
                  key={key}
                  className="grid grid-cols-[200px_1fr] items-start gap-3 rounded-[4px] border border-border/10 px-3 py-2"
                >
                  <dt className="text-xs font-medium text-muted-foreground pt-0.5">
                    {formatKey(key)}
                  </dt>
                  <dd
                    className={
                      isError
                        ? "text-sm break-words text-amber-600 dark:text-amber-500"
                        : "text-sm break-words"
                    }
                  >
                    {renderValue(key, value)}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        {columns && !hideColumns && <ColumnSchema columns={columns} />}
      </CardContent>
    </Card>
  );
}

function ColumnSchema({ columns }: { columns: Column[] }) {
  const { t } = useTranslation();

  return (
    <div className="rounded-[4px] border border-border/10">
      <div className="flex items-center justify-between border-b border-border/10 px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground">
          {t("assets.detail.assetMetadata.keys.column_names")}
        </span>
        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
          {columns.length}
        </span>
      </div>
      <dl className="max-h-[280px] divide-y divide-border/10 overflow-auto">
        {columns.map((column) => (
          <div
            key={column.name}
            className="grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-1.5"
          >
            <dt className="truncate font-mono text-xs" title={column.name}>
              {column.name}
            </dt>
            {column.type ? (
              <dd className="shrink-0 rounded-[3px] border border-border/40 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                {column.type}
              </dd>
            ) : (
              <dd className="shrink-0 text-[10px] text-muted-foreground">—</dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}
