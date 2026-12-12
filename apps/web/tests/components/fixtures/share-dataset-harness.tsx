import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import { ShareDatasetSheet } from "@/components/shared-datasets/share-dataset-sheet";

/**
 * The publish form as a data request opens it. "Refresh" stands for the request
 * being loaded again behind the open form: the same preset, as a new object.
 */
export function ShareDatasetHarness() {
  const [version, setVersion] = React.useState(0);
  const [open, setOpen] = React.useState(true);
  const preset = React.useMemo(
    () => ({
      owningGroupId: "g-admins",
      audienceGroupIds: ["g-viewers"],
      lockOwner: true,
      name: "Orders by region",
      description: version ? "Refreshed" : "First",
    }),
    [version],
  );
  return (
    <NamespaceProvider slug="shop">
      <button type="button" data-testid="refresh" onClick={() => setVersion((v) => v + 1)} />
      <button type="button" data-testid="reopen" onClick={() => setOpen(true)} />
      <ShareDatasetSheet
        open={open}
        sql="SELECT 1"
        preset={preset}
        onClose={() => setOpen(false)}
        onShared={() => undefined}
      />
    </NamespaceProvider>
  );
}
