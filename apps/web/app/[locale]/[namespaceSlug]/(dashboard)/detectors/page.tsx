"use client";

import { useNsPath } from "@/lib/ns-path";
import Link from "next/link";
import { FlaskConical, Plus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { CustomDetectorsTable } from "@/components/custom-detectors-table";

import { useTranslation } from "@/hooks/use-translation";
import { PageHeading } from "@/components/page-title";

export default function CustomDetectorsPage() {
  const nsPath = useNsPath();
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <FlaskConical className="size-7" />
            <PageHeading>
              {t("detectors.title")}
            </PageHeading>
          </div>
        </div>
        <Button asChild className="rounded-[4px] border-2 border-border">
          <Link href={nsPath("/detectors/new")}>
            <Plus className="mr-2 h-4 w-4" />
            {t("detectors.newDetector")}
          </Link>
        </Button>
      </div>

      <CustomDetectorsTable />
    </div>
  );
}
