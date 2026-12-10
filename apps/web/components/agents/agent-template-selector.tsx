"use client";

import * as React from "react";
import type { AgentTemplateDto } from "@workspace/api-client";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components";
import { Bot, Plus } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { AGENT_CATEGORY_ICONS } from "./agent-badges";
import { plainEventLabel } from "./agent-helpers";

export function AgentTemplateSelector({
  templates,
  onSelect,
}: {
  templates: AgentTemplateDto[];
  onSelect: (template: AgentTemplateDto | null) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">
          {t("agents.templates.heading")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("agents.templates.subtitle")}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card
          clickable
          onClick={() => onSelect(null)}
          className="flex flex-col justify-between rounded-[6px] border-2 border-dashed"
        >
          <CardHeader className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="rounded-[4px] border bg-muted/40 p-2">
                <Plus className="h-4 w-4" />
              </div>
              <Badge variant="outline">{t("agents.templates.blankBadge")}</Badge>
            </div>
            <CardTitle className="text-base">
              {t("agents.templates.blankTitle")}
            </CardTitle>
            <CardDescription>
              {t("agents.templates.blankDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {t("agents.templates.blankHint")}
            </p>
          </CardContent>
        </Card>

        {templates.map((tpl) => {
          const Icon = AGENT_CATEGORY_ICONS[tpl.category] ?? Bot;
          return (
            <Card
              key={tpl.id}
              clickable
              onClick={() => onSelect(tpl)}
              className="flex flex-col justify-between rounded-[6px] border-2"
            >
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="rounded-[4px] border bg-muted/40 p-2">
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <Badge variant="outline">
                    {t(`agents.categories.${tpl.category}` as never)}
                  </Badge>
                </div>
                <CardTitle className="text-base">{tpl.name}</CardTitle>
                <CardDescription>{tpl.summary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {tpl.eventTypes.map((ev) => (
                    <Badge
                      key={ev}
                      variant="secondary"
                      className="text-[11px] font-normal"
                    >
                      {plainEventLabel(ev)}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
