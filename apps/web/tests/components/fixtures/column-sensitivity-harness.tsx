import * as React from "react";
import {
  DetectorColumnSensitivity,
  NO_SENSITIVITY,
  type ColumnSensitivity,
} from "@/components/detector-column-sensitivity";

/** Keeps what was saved, as the detector page does. */
export function ColumnSensitivityHarness({
  wholeTable,
  saved = NO_SENSITIVITY,
  reloaded,
}: {
  wholeTable: boolean;
  saved?: ColumnSensitivity;
  reloaded?: ColumnSensitivity;
}) {
  const [value, setValue] = React.useState(saved);
  return (
    <div>
      <DetectorColumnSensitivity
        detectorId="d-1"
        value={value}
        wholeTable={wholeTable}
        onSaved={setValue}
      />
      {reloaded ? (
        <button type="button" onClick={() => setValue(reloaded)}>
          Reload from server
        </button>
      ) : null}
    </div>
  );
}
