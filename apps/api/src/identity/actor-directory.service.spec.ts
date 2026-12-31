import { ActorDirectoryService } from './actor-directory.service';

const none = { findMany: jest.fn().mockResolvedValue([]) };

const directory = new ActorDirectoryService(
  {
    dataConnection: none,
    workflow: none,
    agent: {
      findMany: jest.fn().mockResolvedValue([{ id: 'a', name: 'Night watch' }]),
    },
  } as never,
  {
    principalNames: jest
      .fn()
      .mockResolvedValue(
        new Map([['u', { displayName: 'Maria Keller', email: null }]]),
      ),
  } as never,
  { names: jest.fn().mockResolvedValue(new Map()) } as never,
  { isActive: () => false } as never,
  {} as never,
);

describe('namesOf', () => {
  it('names a person, and the agent that works with their rights', async () => {
    const names = await directory.namesOf(
      ['user:u', 'user:u@mcp:t', 'user:u@agent:a'],
      't1',
    );
    expect(Object.fromEntries(names)).toEqual({
      'user:u': 'Maria Keller',
      'user:u@mcp:t': 'Maria Keller',
      'user:u@agent:a': 'Night watch',
    });
  });

  it('leaves out who has no name', async () => {
    const names = await directory.namesOf(
      ['user:gone', 'user:u@agent:gone', 'system:scheduler'],
      't1',
    );
    expect(names.size).toBe(0);
  });
});
