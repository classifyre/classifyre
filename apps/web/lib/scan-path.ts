/**
 * The page of a scan, inside the source it scanned. A scan of a workflow's
 * results has one inside the workflow too. `/scans/<id>` finds the right one,
 * for links that only know the scan.
 */
export const scanPath = (sourceId: string, scanId: string): string =>
  `/sources/${sourceId}/scans/${scanId}`;

export const workflowScanPath = (workflowId: string, scanId: string): string =>
  `/workflows/${workflowId}/scans/${scanId}`;
