"use client";

import { nsPath } from "@/lib/ns-path";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { CasesGrid } from "@/components/cases/cases-grid";
import { InquiriesTable } from "@/components/inquiries-table";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { PageHeading } from "@/components/page-title";

export default function CasesPage() {
  return (
    <React.Suspense>
      <CasesPageInner />
    </React.Suspense>
  );
}

function CasesPageInner() {
  const router = useRouter();
  const { t } = useTranslation();
  const canEditCase = useCan("case.edit");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <PageHeading>
            {t("nav.cases")}
          </PageHeading>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canEditCase && (
            <Button
              variant="outline"
              onClick={() => router.push(nsPath("/cases/inquiries/new"))}
            >
              <Sparkles className="h-4 w-4" /> {t("investigations.page.newInquiry")}
            </Button>
          )}
          {canEditCase && (
            <Button
              onClick={() => router.push(nsPath("/cases/new/investigation"))}
              data-testid="new-case-button"
            >
              <Plus className="h-4 w-4" /> {t("cases.page.newCase")}
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="all" urlParam="tab">
        <TabsList>
          <TabsTrigger value="all">{t("nav.cases")}</TabsTrigger>
          <TabsTrigger value="inquiries">
            {t("cases.page.tabInquiries")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <CasesGrid />
        </TabsContent>

        <TabsContent value="inquiries">
          <InquiriesTable />
        </TabsContent>
      </Tabs>
    </div>
  );
}
