"use client";

import { useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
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
  updateDataProduct,
  useDataProductOptions,
  type DataProductDto,
} from "@/lib/data-products";

/**
 * Hands a Data Product, and with it every Output Port, to another of the
 * person's groups. Each table it reads then waits for its owner to agree to
 * the new team, so the product pauses until they do.
 */
export function MoveProductButton({
  product,
  onMoved,
}: {
  product: Pick<DataProductDto, "id" | "name" | "owningGroup">;
  onMoved: (product: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: options } = useDataProductOptions(open);
  const groups = (options?.groups ?? []).filter(
    (group) => group.id !== product.owningGroup?.id,
  );
  const chosen = groupId || groups[0]?.id || "";

  const move = async () => {
    setSaving(true);
    try {
      const moved = await updateDataProduct(product.id, {
        owningGroupId: chosen,
      });
      toast.success(
        t("dataProducts.move.movedToast", {
          name: product.name,
          team: moved.owningGroup?.name ?? "",
        }),
      );
      setOpen(false);
      onMoved(moved);
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 px-1.5 text-xs"
        onClick={() => setOpen(true)}
        data-testid="dp-move-btn"
      >
        <ArrowRightLeft className="mr-1 size-3.5" aria-hidden />
        {t("dataProducts.move.button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("dataProducts.move.title", { name: product.name })}
            </DialogTitle>
            <DialogDescription>{t("dataProducts.move.desc")}</DialogDescription>
          </DialogHeader>
          {options && groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("dataProducts.move.noOtherGroup")}
            </p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="dp-move-group">
                {t("dataProducts.fields.owningGroup")}
              </Label>
              <Select value={chosen} onValueChange={setGroupId}>
                <SelectTrigger id="dp-move-group">
                  <SelectValue
                    placeholder={t("dataProducts.publish.selectGroup")}
                  />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!chosen || saving}
              onClick={() => void move()}
              data-testid="dp-move-confirm"
            >
              {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              {t("dataProducts.move.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
