-- An automatic approval is for the team it was given to, as an owner's
-- approval is: a move asks again unless the new team answers for the table.
-- Rows from before name the product's current team.
UPDATE "data_product_input_consents" c
SET "approved_owning_group_id" = d."owning_group_id"
FROM "data_products" d
WHERE d."id" = c."data_product_id"
  AND c."status" = 'auto_approved'
  AND c."approved_owning_group_id" IS NULL
  AND d."owning_group_id" IS NOT NULL;
