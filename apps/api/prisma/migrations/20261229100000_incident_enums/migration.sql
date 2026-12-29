-- Incidents: affected objects on the board and on the timeline. New enum values
-- live in their own migration: they cannot be used in the transaction that adds
-- them.
ALTER TYPE "CaseBoardItemKind" ADD VALUE IF NOT EXISTS 'SUBJECT';
ALTER TYPE "CaseActivityType" ADD VALUE IF NOT EXISTS 'SUBJECT_ADDED';
ALTER TYPE "CaseActivityType" ADD VALUE IF NOT EXISTS 'SUBJECT_REMOVED';
ALTER TYPE "CaseActivityType" ADD VALUE IF NOT EXISTS 'SIGNAL_RAISED';
ALTER TYPE "CaseActivityType" ADD VALUE IF NOT EXISTS 'SIGNAL_RECOVERED';
