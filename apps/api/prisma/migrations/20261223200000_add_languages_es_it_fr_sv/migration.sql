-- Spanish, Italian, French and Swedish as instance languages.
-- In a migration of their own: PostgreSQL cannot use a new enum value in the
-- transaction that adds it.
ALTER TYPE "InstanceLanguage" ADD VALUE IF NOT EXISTS 'SPANISH';
ALTER TYPE "InstanceLanguage" ADD VALUE IF NOT EXISTS 'ITALIAN';
ALTER TYPE "InstanceLanguage" ADD VALUE IF NOT EXISTS 'FRENCH';
ALTER TYPE "InstanceLanguage" ADD VALUE IF NOT EXISTS 'SWEDISH';
