"use client";

import * as React from "react";
import type {
  AgentActionGroupDto,
  AgentTriggerEventDto,
  AiProviderConfigResponseDto,
} from "@workspace/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@workspace/ui/components";
import { ChevronDown, ChevronRight, Lock } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import {
  AGENT_CATEGORY_ORDER,
  plainEventLabel,
  type AgentCategoryValue,
} from "./agent-helpers";

export type SimpleOption = { id: string; label: string; sub?: string };

export function BasicsStep({
  name,
  setName,
  description,
  setDescription,
  category,
  setCategory,
  aiProviderConfigId,
  setAiProviderConfigId,
  chatProviders,
}: {
  name: string;
  setName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  category: AgentCategoryValue;
  setCategory: (v: AgentCategoryValue) => void;
  aiProviderConfigId: string;
  setAiProviderConfigId: (v: string) => void;
  chatProviders: AiProviderConfigResponseDto[];
}) {
  const { t } = useTranslation();

  return (
    <Card className="rounded-[6px] border-2">
      <CardHeader>
        <CardTitle className="text-base">
          {t("agents.editor.steps.basics")}
        </CardTitle>
        <CardDescription>{t("agents.editor.basicsDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="agent-name">{t("agents.editor.nameLabel")}</Label>
          <Input
            id="agent-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("agents.editor.namePlaceholder")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-desc">{t("agents.editor.descLabel")}</Label>
          <Input
            id="agent-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("agents.editor.descPlaceholder")}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("agents.editor.categoryLabel")}</Label>
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as AgentCategoryValue)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AGENT_CATEGORY_ORDER.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {t(`agents.categories.${cat}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("agents.editor.modelLabel")}</Label>
            <Select
              value={aiProviderConfigId}
              onValueChange={setAiProviderConfigId}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEFAULT">
                  {t("agents.editor.modelDefault")}
                </SelectItem>
                {chatProviders.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({p.model})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function TriggersStep({
  eventsByCategory,
  eventTypes,
  onToggleEvent,
}: {
  eventsByCategory: Array<
    [string, { title: string; events: AgentTriggerEventDto[] }]
  >;
  eventTypes: string[];
  onToggleEvent: (eventType: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <Card className="rounded-[6px] border-2">
      <CardHeader>
        <CardTitle className="text-base">
          {t("agents.editor.steps.triggers")}
        </CardTitle>
        <CardDescription>{t("agents.editor.triggersDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {eventsByCategory.map(([catId, group]) => (
          <div key={catId} className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.12em] text-muted-foreground">
              {group.title}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.events.map((ev) => {
                const checked = eventTypes.includes(ev.type);
                return (
                  <label
                    key={ev.type}
                    className={`flex items-start gap-2.5 rounded-[4px] border p-2.5 text-xs transition-colors ${
                      !ev.allowed
                        ? "cursor-not-allowed opacity-50"
                        : checked
                          ? "border-primary bg-primary/[0.06]"
                          : "cursor-pointer hover:bg-muted/30"
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={!ev.allowed}
                      onCheckedChange={() => onToggleEvent(ev.type)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium text-foreground">
                        {plainEventLabel(ev.type)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {ev.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function ScopeStep({
  scopeType,
  setScopeType,
  scopeSearch,
  setScopeSearch,
  sources,
  assets,
  scopeSourceIds,
  setScopeSourceIds,
  scopeAssetIds,
  setScopeAssetIds,
}: {
  scopeType: "WORKSPACE" | "GOVERNED" | "SELECTED";
  setScopeType: (v: "WORKSPACE" | "GOVERNED" | "SELECTED") => void;
  scopeSearch: string;
  setScopeSearch: (v: string) => void;
  sources: SimpleOption[];
  assets: SimpleOption[];
  scopeSourceIds: string[];
  setScopeSourceIds: React.Dispatch<React.SetStateAction<string[]>>;
  scopeAssetIds: string[];
  setScopeAssetIds: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const { t } = useTranslation();
  const needle = scopeSearch.trim().toLowerCase();

  return (
    <Card className="rounded-[6px] border-2">
      <CardHeader>
        <CardTitle className="text-base">
          {t("agents.editor.steps.scope")}
        </CardTitle>
        <CardDescription>{t("agents.editor.scopeDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {(["WORKSPACE", "GOVERNED", "SELECTED"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setScopeType(opt)}
              className={`rounded-[6px] border-2 p-3 text-left transition-colors ${
                scopeType === opt
                  ? "border-primary bg-primary/[0.06]"
                  : "border-border hover:bg-muted/30"
              }`}
            >
              <p className="text-sm font-semibold">
                {t(`agents.scope.${opt}.title`)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(`agents.scope.${opt}.desc`)}
              </p>
            </button>
          ))}
        </div>

        {scopeType === "SELECTED" && (
          <div className="space-y-3 rounded-[4px] border bg-muted/15 p-3">
            <Input
              value={scopeSearch}
              onChange={(e) => setScopeSearch(e.target.value)}
              placeholder={t("agents.editor.scopeSearchPlaceholder")}
              className="h-9"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("agents.editor.sourcesList")} ({scopeSourceIds.length})
                </p>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-[4px] border bg-background p-2">
                  {sources
                    .filter(
                      (s) => !needle || s.label.toLowerCase().includes(needle),
                    )
                    .map((s) => (
                      <label
                        key={s.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/40"
                      >
                        <Checkbox
                          checked={scopeSourceIds.includes(s.id)}
                          onCheckedChange={(checked) =>
                            setScopeSourceIds((prev) =>
                              checked
                                ? [...new Set([...prev, s.id])]
                                : prev.filter((id) => id !== s.id),
                            )
                          }
                        />
                        <span className="truncate">{s.label}</span>
                      </label>
                    ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("agents.editor.assetsList")} ({scopeAssetIds.length})
                </p>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-[4px] border bg-background p-2">
                  {assets
                    .filter(
                      (a) => !needle || a.label.toLowerCase().includes(needle),
                    )
                    .map((a) => (
                      <label
                        key={a.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/40"
                      >
                        <Checkbox
                          checked={scopeAssetIds.includes(a.id)}
                          onCheckedChange={(checked) =>
                            setScopeAssetIds((prev) =>
                              checked
                                ? [...new Set([...prev, a.id])]
                                : prev.filter((id) => id !== a.id),
                            )
                          }
                        />
                        <span className="truncate">
                          {a.label}
                          {a.sub ? ` (${a.sub})` : ""}
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function InstructionsStep({
  instructions,
  setInstructions,
}: {
  instructions: string;
  setInstructions: (v: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <Card className="rounded-[6px] border-2">
      <CardHeader>
        <CardTitle className="text-base">
          {t("agents.editor.steps.instructions")}
        </CardTitle>
        <CardDescription>{t("agents.editor.instructionsDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Textarea
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={9}
          placeholder={t("agents.editor.instructionsPlaceholder")}
          className="font-sans text-sm"
        />
        <p className="text-xs text-muted-foreground">
          {t("agents.editor.instructionsTip")}
        </p>
      </CardContent>
    </Card>
  );
}

export function ActionsStep({
  actionGroups,
  toolGroups,
  onSetGroupMode,
  maxRunsPerHour,
  setMaxRunsPerHour,
  showAdvancedTools,
  setShowAdvancedTools,
  extraToolNames,
  setExtraToolNames,
}: {
  actionGroups: AgentActionGroupDto[];
  toolGroups: string[];
  onSetGroupMode: (groupId: string, mode: "read" | "write", enabled: boolean) => void;
  maxRunsPerHour: number;
  setMaxRunsPerHour: (v: number) => void;
  showAdvancedTools: boolean;
  setShowAdvancedTools: React.Dispatch<React.SetStateAction<boolean>>;
  extraToolNames: string[];
  setExtraToolNames: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const { t } = useTranslation();

  return (
    <Card className="rounded-[6px] border-2">
      <CardHeader>
        <CardTitle className="text-base">
          {t("agents.editor.steps.actions")}
        </CardTitle>
        <CardDescription>{t("agents.editor.actionsDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-[4px] border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-foreground">
          {t("agents.editor.humanReviewAlwaysOn")}
        </div>

        <div className="divide-y rounded-[4px] border">
          {actionGroups.map((group) => {
            const readOn =
              toolGroups.includes(`${group.id}:read`) ||
              toolGroups.includes(`${group.id}:write`);
            const writeOn = toolGroups.includes(`${group.id}:write`);
            return (
              <div
                key={group.id}
                className="flex flex-col justify-between gap-3 p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{group.title}</span>
                    {!group.canRead && (
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <Lock className="h-2.5 w-2.5" />
                        {t("agents.editor.noPermission")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {group.description}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <label className="flex items-center gap-2 text-xs">
                    <span>{t("agents.editor.readToggle")}</span>
                    <Switch
                      checked={readOn}
                      disabled={!group.canRead}
                      onCheckedChange={(checked) =>
                        onSetGroupMode(group.id, "read", checked)
                      }
                    />
                  </label>
                  {group.hasWriteTools && (
                    <label className="flex items-center gap-2 text-xs">
                      <span>{t("agents.editor.actToggle")}</span>
                      <Switch
                        checked={writeOn}
                        disabled={!group.canWrite}
                        onCheckedChange={(checked) =>
                          onSetGroupMode(group.id, "write", checked)
                        }
                      />
                    </label>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="agent-max-runs">
              {t("agents.editor.rateLimitLabel")}
            </Label>
            <Input
              id="agent-max-runs"
              type="number"
              min={1}
              max={200}
              value={maxRunsPerHour}
              onChange={(e) =>
                setMaxRunsPerHour(
                  Math.min(200, Math.max(1, Number(e.target.value) || 20)),
                )
              }
            />
            <p className="text-xs text-muted-foreground">
              {t("agents.editor.rateLimitHint")}
            </p>
          </div>
        </div>

        <div className="border-t pt-3">
          <button
            type="button"
            onClick={() => setShowAdvancedTools((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {showAdvancedTools ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            {t("agents.editor.advancedToolsToggle")}
          </button>
          {showAdvancedTools && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                {t("agents.editor.advancedToolsHint")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {actionGroups
                  .flatMap((g) => [...g.readTools, ...g.writeTools])
                  .map((toolName) => {
                    const selected = extraToolNames.includes(toolName);
                    return (
                      <Button
                        key={toolName}
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        className="h-6 px-2 font-mono text-[11px]"
                        onClick={() =>
                          setExtraToolNames((prev) =>
                            prev.includes(toolName)
                              ? prev.filter((n) => n !== toolName)
                              : [...prev, toolName],
                          )
                        }
                      >
                        {toolName}
                      </Button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
