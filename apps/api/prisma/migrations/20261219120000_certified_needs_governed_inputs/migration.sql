-- Workspace setting: certify only Data Products whose inputs are all governed.
ALTER TABLE "instance_settings"
  ADD COLUMN IF NOT EXISTS "certified_needs_governed_inputs" BOOLEAN NOT NULL DEFAULT false;
