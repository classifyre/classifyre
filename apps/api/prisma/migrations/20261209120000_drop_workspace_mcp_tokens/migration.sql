-- MCP tokens belong to the tenant now (public.iam_mcp_tokens, one endpoint
-- POST /mcp for every workspace). Workspace tokens and their tool-group
-- scoping are gone; clients need a new tenant token.
DROP TABLE IF EXISTS "mcp_access_tokens";
