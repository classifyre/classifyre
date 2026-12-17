"use client";

import { useState } from "react";
import { HandHelping, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  claimDataProduct,
  useDataProductOptions,
  type DataProductDto,
} from "@/lib/data-products";

/** A publishing team takes a proposed Data Product on. */
export function ClaimProductButton({
  product,
  onClaimed,
}: {
  product: Pick<DataProductDto, "id" | "name">;
  onClaimed: (product: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: options } = useDataProductOptions(open);
  const chosen = groupId || options?.groups[0]?.id || "";

  const claim = async () => {
    setSaving(true);
    try {
      const claimed = await claimDataProduct(product.id, {
        owningGroupId: chosen,
      });
      toast.success(t("dataProducts.proposal.claimedToast", { name: product.name }));
      setOpen(false);
      onClaimed(claimed);
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} data-testid="dp-claim-btn">
        <HandHelping className="mr-1.5 size-4" aria-hidden />
        {t("dataProducts.proposal.claim")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("dataProducts.proposal.claimTitle", { name: product.name })}
            </DialogTitle>
            <DialogDescription>
              {t("dataProducts.proposal.claimDesc")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="dp-claim-group">
              {t("dataProducts.fields.owningGroup")}
            </Label>
            <Select value={chosen} onValueChange={setGroupId}>
              <SelectTrigger id="dp-claim-group">
                <SelectValue
                  placeholder={t("dataProducts.publish.selectGroup")}
                />
              </SelectTrigger>
              <SelectContent>
                {(options?.groups ?? []).map((group) => (
                  <SelectItem key={group.id} value={group.id}>
                    {group.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!chosen || saving}
              onClick={() => void claim()}
              data-testid="dp-claim-confirm"
            >
              {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              {t("dataProducts.proposal.claim")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
