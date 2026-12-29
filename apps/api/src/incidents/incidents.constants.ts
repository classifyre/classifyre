import type { CaseStatus } from '@prisma/client';

/** Per-namespace queue of failures and recoveries, one at a time. */
export const INCIDENT_SIGNALS_QUEUE = 'incidents.signals';

export const OPEN_INCIDENT: CaseStatus[] = ['OPEN', 'IN_PROGRESS'];

/** Findings, or tables, an incident brings along by itself. */
export const MAX_EVIDENCE = 20;
/** Objects one incident can list. */
export const MAX_SUBJECTS = 100;
