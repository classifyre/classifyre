import type { AccessRefusal } from './identity/identity.service';

/** What an MCP client is told when its token's owner has no access now. */
export function mcpOwnerRefusal(refused: AccessRefusal) {
  return refused === 'directory-sign-in'
    ? {
        error: 'Unauthorized',
        code: 'DIRECTORY_SIGN_IN_REQUIRED',
        message:
          'The person this token belongs to must sign in to Classifyre through their company directory again.',
      }
    : {
        error: 'Unauthorized',
        code: 'MCP_OWNER_NO_ACCESS',
        message:
          'The person this token belongs to no longer has access to this workspace.',
      };
}
