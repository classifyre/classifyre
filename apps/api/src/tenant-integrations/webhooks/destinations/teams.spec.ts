import { chatMessageOf, type ChatMessage } from './chat-message';
import {
  envelope,
  httpResult,
  prepareInput,
  TEAMS_WORKFLOW_URL,
  VALID_CONFIGS,
} from './destination.fixtures';
import { TEAMS_MAX_BYTES, teamsCard, teamsDestination } from './teams';

type Card = {
  version: string;
  body: { type: string; style?: string; text?: string; facts?: unknown[] }[];
  actions: { type: string; url: string }[];
};

const cardOf = (message: Record<string, unknown>): Card =>
  (message.attachments as { content: Card }[])[0].content;

describe('teamsCard', () => {
  it('sends an Adaptive Card message', () => {
    const message = teamsCard(chatMessageOf(envelope()));
    expect(message.type).toBe('message');
    const attachment = (message.attachments as Record<string, unknown>[])[0];
    expect(attachment.contentType).toBe(
      'application/vnd.microsoft.card.adaptive',
    );
    expect(attachment.contentUrl).toBeNull();
    const card = cardOf(message);
    expect(card.version).toBe('1.4');
    expect(card.body[0]).toMatchObject({
      type: 'Container',
      style: 'attention',
    });
    expect(card.body.map((element) => element.type)).toEqual([
      'Container',
      'TextBlock',
      'FactSet',
      'TextBlock',
    ]);
    expect(card.body[3].text).toBe(
      'Finance · scan.failed · {{DATE(2026-12-09T14:03:27Z, SHORT)}} {{TIME(2026-12-09T14:03:27Z)}}',
    );
    expect(card.actions).toEqual([
      {
        type: 'Action.OpenUrl',
        title: 'Open in Classifyre',
        url: 'https://classifyre.example.com/finance/sources/src-1',
      },
    ]);
  });

  it('styles by tone, and has no button without a link', () => {
    const card = cardOf(
      teamsCard(
        chatMessageOf(
          envelope({
            type: 'scan.completed',
            data: {},
            subject: { type: 'scan', name: 'x', url: null },
          }),
        ),
      ),
    );
    expect(card.body[0].style).toBe('good');
    expect(card.actions).toEqual([]);
  });

  it('stays far below the 28 KB limit with the largest message', () => {
    const data = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`k${i}`, 'v'.repeat(5000)]),
    );
    const size = Buffer.byteLength(
      JSON.stringify(
        teamsCard(
          chatMessageOf(
            envelope({
              data: {
                ...data,
                message: 'm'.repeat(5000),
                title: 't'.repeat(5000),
              },
            }),
          ),
        ),
      ),
    );
    expect(size).toBeLessThan(28 * 1024);
  });

  const heavy = (patch: Partial<ChatMessage>): ChatMessage => ({
    ...chatMessageOf(envelope()),
    ...patch,
  });
  const weight = (message: ChatMessage) =>
    Buffer.byteLength(JSON.stringify(teamsCard(message)));

  it('fits a heavier message by dropping facts first', () => {
    const facts = Array.from({ length: 10 }, (_, i) => ({
      label: `${i}`.repeat(4000),
      value: 'v',
    }));
    const card = cardOf(teamsCard(heavy({ facts, summary: 'Short.' })));
    expect(weight(heavy({ facts, summary: 'Short.' }))).toBeLessThanOrEqual(
      TEAMS_MAX_BYTES,
    );
    const factSet = card.body.find((block) => block.type === 'FactSet');
    expect(factSet?.facts?.length ?? 0).toBeLessThan(10);
    expect(factSet?.facts?.length ?? 0).toBeGreaterThan(0);
    expect(card.body.some((block) => block.text === 'Short.')).toBe(true);
  });

  it('then cuts the summary, multi-byte text included', () => {
    for (const summary of ['s'.repeat(60_000), '🔥'.repeat(20_000)]) {
      const message = heavy({ summary });
      expect(weight(message)).toBeLessThanOrEqual(TEAMS_MAX_BYTES);
      const texts = cardOf(teamsCard(message)).body.map((b) => b.text ?? '');
      expect(texts.some((text) => text.endsWith('…'))).toBe(true);
      expect(JSON.stringify(cardOf(teamsCard(message)))).toContain(
        message.title,
      );
    }
  });
});

describe('Teams workflow destination', () => {
  const destination = teamsDestination;

  it.each([
    TEAMS_WORKFLOW_URL,
    'https://default0a1b.12.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke?api-version=1&sig=s3cr3t',
  ])('takes a workflow trigger URL', (workflowUrl) => {
    expect(
      destination.parse({ settings: {}, credentials: { workflowUrl } })
        .credentials.workflowUrl,
    ).toContain('sig=');
  });

  it.each([
    [
      'an Office 365 connector URL',
      'https://contoso.webhook.office.com/webhookb2/x',
    ],
    ['a look-alike host', 'https://logic.azure.com.attacker.test/workflows/x'],
    ['plain http', TEAMS_WORKFLOW_URL.replace('https', 'http')],
  ])('refuses %s', (_case, workflowUrl) => {
    expect(() =>
      destination.parse({ settings: {}, credentials: { workflowUrl } }),
    ).toThrow(/Teams workflow URL/);
  });

  it('describes and logs the origin only: the query holds the signature', () => {
    const config = destination.parse(VALID_CONFIGS.teams);
    const prepared = destination.prepare(prepareInput(config));
    expect(prepared.url).toContain('sig=SiGnAtUrE');
    expect(prepared.logUrl).toBe(
      'https://prod-12.westeurope.logic.azure.com/…',
    );
    expect(destination.describe(config)).not.toContain('sig=');
  });

  it('reads 202 as success and names the error otherwise', () => {
    expect(destination.outcome(httpResult({ status: 202 })).verdict).toBe(
      'success',
    );
    expect(
      destination.outcome(
        httpResult({
          status: 400,
          body: '{"error":{"code":"InvalidRequestContent","message":"The input body is not valid JSON."}}',
        }),
      ),
    ).toEqual({
      verdict: 'permanent',
      retryAfterMs: null,
      error: 'Teams: The input body is not valid JSON.',
    });
  });
});
