"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  fetchWorkspaceGroups,
  requestDataProductAccess,
  type DataProductDto,
  type DataProductGroupDto,
} from "@/lib/data-products";

/** Asking for a Data Product: one request covers all its output ports. */
export function RequestProductAccessDialog({
  product,
  open,
  onOpenChange,
  onRequested,
}: {
  product: Pick<DataProductDto, "id" | "name">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequested: () => void;
}) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<DataProductGroupDto[]>([]);
  const [groupId, setGroupId] = useState("");
  const [reason, setReason] = useState("");
  const [durationDays, setDurationDays] = useState(90);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetchWorkspaceGroups()
      .then((mapped) => {
        setGroups(mapped);
        if (!groupId && mapped[0]) setGroupId(mapped[0].id);
      })
      .catch(() => setGroups([]));
  }, [open, groupId]);

  const handleSubmit = async () => {
    if (!groupId || !reason.trim()) return;
    setSaving(true);
    try {
      await requestDataProductAccess(product.id, {
        groupId,
        reason: reason.trim(),
        durationDays,
      });
      toast.success(t("dataProducts.access.requestedToast"));
      setReason("");
      onOpenChange(false);
      onRequested();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dataProducts.access.requestDialogTitle", {
              name: product.name,
            })}
          </DialogTitle>
          <DialogDescription>
            {t("dataProducts.access.requestDialogDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("dataProducts.access.group")} *</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-req-reason">
              {t("dataProducts.access.reasonLabel")} *
            </Label>
            <Textarea
              id="dp-req-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-req-days">
              {t("dataProducts.access.durationDays")}
            </Label>
            <Input
              id="dp-req-days"
              type="number"
              min={1}
              max={365}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) || 90)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!groupId || !reason.trim() || saving}
            onClick={() => void handleSubmit()}
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.actions.requestAccess")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
