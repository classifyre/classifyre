import { mcpOwnerRefusal } from './mcp-owner-refusal';

describe('an MCP token whose owner has no access', () => {
  it('says when the owner only has to sign in again', () => {
    expect(mcpOwnerRefusal('directory-sign-in')).toEqual({
      error: 'Unauthorized',
      code: 'DIRECTORY_SIGN_IN_REQUIRED',
      message:
        'The person this token belongs to must sign in to Classifyre through their company directory again.',
    });
  });

  it('says when the owner has no access any more', () => {
    expect(mcpOwnerRefusal('no-access')).toEqual({
      error: 'Unauthorized',
      code: 'MCP_OWNER_NO_ACCESS',
      message:
        'The person this token belongs to no longer has access to this workspace.',
    });
  });
});
