import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { CustomDetectorTrainingStatus } from '@prisma/client';
import { CustomDetectorsService } from './custom-detectors.service';

describe('CustomDetectorsService', () => {
  function createService() {
    const prisma = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
      finding: { updateMany: jest.fn() },
      customDetectorExtraction: { updateMany: jest.fn() },
      customDetector: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      customDetectorFeedback: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      customDetectorTrainingRun: {
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
      },
      customDetectorTrainingExample: {
        findMany: jest.fn(),
        createMany: jest.fn(),
        deleteMany: jest.fn(),
        findFirst: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      source: {
        findUnique: jest.fn(),
      },
      aiProviderConfig: {
        findUnique: jest.fn(),
      },
    };

    const aiProviderConfigService = {
      get: jest.fn().mockResolvedValue({ id: 'ai-1' }),
      getRuntimeConfig: jest.fn().mockResolvedValue({
        provider: 'CLAUDE',
        model: 'claude-sonnet-4-5',
        apiKey: 'sk-test',
        baseUrl: null,
        contextSize: 128000,
        supportsVision: true,
      }),
    };

    const service = new CustomDetectorsService(
      prisma as any,
      aiProviderConfigService as any,
    );
    prisma.$queryRaw.mockResolvedValue([]);

    return { service, prisma, aiProviderConfigService };
  }

  it('creates a custom detector with a GLINER2 pipeline schema', async () => {
    const { service, prisma } = createService();

    const pipelineSchema = {
      type: 'GLINER2',
      entities: {
        risk_term: { description: 'Legal risk term', required: false },
      },
      classification: {},
      validation: { confidence_threshold: 0.8, rules: [] },
    };

    prisma.customDetector.create.mockResolvedValue({
      id: 'det-1',
      key: 'cust_legal_risk',
      name: 'Legal Risk Detector',
      description: 'Detect risk terms',
      isActive: true,
      version: 1,
      pipelineSchema,
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    const result = await service.create({
      name: 'Legal Risk Detector',
      key: 'cust_legal_risk',
      pipelineSchema,
    });

    expect(prisma.customDetector.create).toHaveBeenCalled();
    expect(result.key).toBe('cust_legal_risk');
    expect(result.pipelineSchema).toEqual(pipelineSchema);
  });

  it('creates an LLM detector and persists the AI provider FK', async () => {
    const { service, prisma, aiProviderConfigService } = createService();

    const pipelineSchema = {
      type: 'LLM',
      system_prompt: 'Classify the sentiment.',
      labels: [{ name: 'good' }, { name: 'bad' }],
    };

    prisma.customDetector.create.mockResolvedValue({
      id: 'det-llm',
      key: 'cust_sentiment',
      name: 'Sentiment',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema,
      aiProviderConfigId: 'ai-1',
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    const result = await service.create({
      name: 'Sentiment',
      key: 'cust_sentiment',
      aiProviderConfigId: 'ai-1',
      pipelineSchema,
    });

    expect(aiProviderConfigService.get).toHaveBeenCalledWith('ai-1');
    expect(prisma.customDetector.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ aiProviderConfigId: 'ai-1' }),
      }),
    );
    expect(result.aiProviderConfigId).toBe('ai-1');
  });

  it('rejects an LLM detector without aiProviderConfigId', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Sentiment',
        pipelineSchema: { type: 'LLM', system_prompt: 'Classify.' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an LLM detector missing system_prompt', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Sentiment',
        aiProviderConfigId: 'ai-1',
        pipelineSchema: { type: 'LLM' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a client-supplied provider_runtime', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Sentiment',
        aiProviderConfigId: 'ai-1',
        pipelineSchema: {
          type: 'LLM',
          system_prompt: 'Classify.',
          provider_runtime: { provider: 'CLAUDE', model: 'x', api_key: 'leak' },
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('injects decrypted provider_runtime into LLM recipe entries', async () => {
    const { service, prisma, aiProviderConfigService } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      {
        id: 'det-llm',
        key: 'cust_sentiment',
        name: 'Sentiment',
        description: null,
        isActive: true,
        aiProviderConfigId: 'ai-1',
        pipelineSchema: { type: 'LLM', system_prompt: 'Classify.' },
      },
    ]);

    const entries = await service.buildRuntimeCustomDetectorsByKeys([
      'cust_sentiment',
    ]);

    expect(aiProviderConfigService.getRuntimeConfig).toHaveBeenCalledWith(
      'ai-1',
    );
    const schema = entries[0].detector.config.pipeline_schema as Record<
      string,
      any
    >;
    expect(schema.provider_runtime).toEqual({
      provider: 'CLAUDE',
      model: 'claude-sonnet-4-5',
      api_key: 'sk-test',
      base_url: null,
      context_size: 128000,
      supports_vision: true,
    });
  });

  it('sends only keys the scan-side CustomDetectorConfig accepts', async () => {
    // The CLI model forbids extra keys: one unknown key fails the detector
    // for the whole scan, silently, while old findings stay cached.
    const { service, prisma } = createService();
    prisma.customDetector.findMany.mockResolvedValue([
      {
        id: 'det-regex',
        key: 'cust_regex',
        name: 'Regex',
        description: 'Finds things',
        isActive: true,
        aiProviderConfigId: null,
        pipelineSchema: { type: 'REGEX', patterns: {} },
      },
    ]);
    const schema = JSON.parse(
      fs.readFileSync(
        path.resolve(
          __dirname,
          '../../../packages/schemas/src/schemas/all_detectors.json',
        ),
        'utf8',
      ),
    );
    const allowed = Object.keys(
      schema.definitions.CustomDetectorConfig.allOf[1].properties,
    );

    const [entry] = await service.buildRuntimeCustomDetectorsByKeys([
      'cust_regex',
    ]);

    for (const key of Object.keys(entry.detector.config)) {
      expect(allowed).toContain(key);
    }
  });

  it('skips an LLM detector whose provider credential cannot be resolved', async () => {
    const { service, prisma, aiProviderConfigService } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      {
        id: 'det-llm',
        key: 'cust_broken',
        name: 'Broken',
        description: null,
        isActive: true,
        aiProviderConfigId: 'ai-1',
        pipelineSchema: { type: 'LLM', system_prompt: 'Classify.' },
      },
      {
        id: 'det-regex',
        key: 'cust_regex',
        name: 'Regex',
        description: null,
        isActive: true,
        aiProviderConfigId: null,
        pipelineSchema: { type: 'REGEX', patterns: [] },
      },
    ]);
    aiProviderConfigService.getRuntimeConfig.mockRejectedValue(
      new Error('AI provider "X" has no API key configured.'),
    );

    const entries = await service.buildRuntimeCustomDetectorsByKeys([
      'cust_broken',
      'cust_regex',
    ]);

    // The broken LLM detector is dropped; the healthy regex detector survives.
    expect(entries.map((e) => e.key)).toEqual(['cust_regex']);
  });

  it('rejects an empty detector name on create', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: '   ',
        pipelineSchema: {
          type: 'REGEX',
          patterns: { x: { pattern: '\\d+' } },
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a whitespace-only detector name on update', async () => {
    const { service, prisma } = createService();
    prisma.customDetector.findUnique.mockResolvedValue({
      id: 'det-1',
      key: 'cust_x',
      name: 'X',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema: { type: 'REGEX', patterns: { x: { pattern: '\\d+' } } },
      aiProviderConfigId: null,
    });

    await expect(
      service.update('det-1', { name: '  \t ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an out-of-range confidence_threshold', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad threshold',
        pipelineSchema: {
          type: 'TEXT_CLASSIFICATION',
          model: 'some/model',
          confidence_threshold: 1.5,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an out-of-range temperature', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad temperature',
        aiProviderConfigId: 'ai-1',
        pipelineSchema: {
          type: 'LLM',
          system_prompt: 'Classify.',
          temperature: 3,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a non-integer top_k', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad top_k',
        pipelineSchema: {
          type: 'IMAGE_CLASSIFICATION',
          top_k: 2.5,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects max_tokens less than 1', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad max_tokens',
        aiProviderConfigId: 'ai-1',
        pipelineSchema: {
          type: 'LLM',
          system_prompt: 'Classify.',
          max_tokens: 0,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects max_findings less than 1', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad max_findings',
        pipelineSchema: {
          type: 'GLINER2',
          entities: { thing: { description: 'a thing', required: false } },
          max_findings: 0,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a REGEX pattern with invalid syntax', async () => {
    const { service } = createService();

    await expect(
      service.create({
        name: 'Bad regex',
        pipelineSchema: {
          type: 'REGEX',
          patterns: { bad: { pattern: '(unterminated' } },
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a REGEX pattern using RE2 named-group syntax', async () => {
    const { service, prisma } = createService();
    const pipelineSchema = {
      type: 'REGEX',
      patterns: { named: { pattern: '(?P<year>\\d{4})-(?P<month>\\d{2})' } },
    };

    prisma.customDetector.create.mockResolvedValue({
      id: 'det-named',
      key: 'cust_named',
      name: 'Named groups',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema,
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    await expect(
      service.create({
        name: 'Named groups',
        pipelineSchema,
      }),
    ).resolves.toBeDefined();
  });

  it('does not false-reject a REGEX pattern with Unicode property escapes', async () => {
    const { service, prisma } = createService();
    const pipelineSchema = {
      type: 'REGEX',
      patterns: { unicode: { pattern: '\\p{L}+' } },
    };

    prisma.customDetector.create.mockResolvedValue({
      id: 'det-unicode',
      key: 'cust_unicode',
      name: 'Unicode',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema,
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    await expect(
      service.create({
        name: 'Unicode',
        pipelineSchema,
      }),
    ).resolves.toBeDefined();
  });

  it('does not false-reject a REGEX pattern with RE2 inline flags', async () => {
    const { service, prisma } = createService();
    const pipelineSchema = {
      type: 'REGEX',
      patterns: { inline: { pattern: '(?i)confidential' } },
    };

    prisma.customDetector.create.mockResolvedValue({
      id: 'det-inline',
      key: 'cust_inline',
      name: 'Inline flags',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema,
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    await expect(
      service.create({
        name: 'Inline flags',
        pipelineSchema,
      }),
    ).resolves.toBeDefined();
  });

  it('strips a deleted detector out of every source config', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findUnique.mockResolvedValue({
      id: 'det-1',
      key: 'nsfw_image_detection',
    });
    prisma.customDetector.delete.mockResolvedValue({ id: 'det-1' });

    await expect(service.delete('det-1')).resolves.toEqual({ deleted: true });

    // One statement per shape a source can hold the reference in:
    // custom_detectors[] and detectors[].
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
    const statements = prisma.$executeRaw.mock.calls.map((call: unknown[]) =>
      JSON.stringify(call[0]),
    );
    expect(statements[0]).toContain('custom_detectors');
    expect(statements[1]).toContain('custom_detector_key');
    for (const statement of statements) {
      expect(statement).toContain('det-1');
      expect(statement).toContain('nsfw_image_detection');
    }
    expect(prisma.customDetector.delete).toHaveBeenCalledWith({
      where: { id: 'det-1' },
    });
  });

  it('propagates a key rename into sources and denormalized key columns', async () => {
    const { service, prisma } = createService();

    const pipelineSchema = { type: 'REGEX', patterns: { x: { pattern: 'a' } } };
    prisma.customDetector.findUnique.mockResolvedValue({
      id: 'det-1',
      key: 'old_key',
      name: 'Detector',
      description: null,
      pipelineSchema,
      isActive: true,
      version: 1,
      aiProviderConfigId: null,
    });
    prisma.customDetector.update.mockResolvedValue({
      id: 'det-1',
      key: 'new_key',
      name: 'Detector',
      description: null,
      pipelineSchema,
      isActive: true,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    await service.update('det-1', { key: 'new_key' });

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
    const statements = prisma.$executeRaw.mock.calls.map((call: unknown[]) =>
      JSON.stringify(call[0]),
    );
    // detectors[] entries follow the key…
    expect(statements[0]).toContain('old_key');
    expect(statements[0]).toContain('new_key');
    // …while key-valued custom_detectors entries are pinned to the ID, which
    // no future rename can break.
    expect(statements[1]).toContain('old_key');
    expect(statements[1]).toContain('det-1');
    for (const model of [
      prisma.finding,
      prisma.customDetectorExtraction,
      prisma.customDetectorFeedback,
    ]) {
      expect(model.updateMany).toHaveBeenCalledWith({
        where: { customDetectorId: 'det-1', customDetectorKey: 'old_key' },
        data: { customDetectorKey: 'new_key' },
      });
    }
  });

  it('leaves sources untouched when the key does not change', async () => {
    const { service, prisma } = createService();

    const pipelineSchema = { type: 'REGEX', patterns: { x: { pattern: 'a' } } };
    prisma.customDetector.findUnique.mockResolvedValue({
      id: 'det-1',
      key: 'same_key',
      name: 'Detector',
      description: null,
      pipelineSchema,
      isActive: true,
      version: 1,
      aiProviderConfigId: null,
    });
    prisma.customDetector.update.mockResolvedValue({
      id: 'det-1',
      key: 'same_key',
      name: 'Renamed',
      description: null,
      pipelineSchema,
      isActive: false,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      trainingRuns: [],
      _count: { findings: 0 },
    });

    await service.update('det-1', { name: 'Renamed', isActive: false });

    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('drops selections whose detector no longer exists instead of failing', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      { id: 'det-1', key: 'alpha' },
    ]);

    await expect(
      service.resolveDetectorSelections(['det-1', 'det-2']),
    ).resolves.toEqual({ ids: ['det-1'], dropped: ['det-2'] });
  });

  it('keeps deactivated detectors selected so unrelated saves are not blocked', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      { id: 'det-1', key: 'alpha' },
    ]);

    await expect(service.resolveDetectorSelections(['det-1'])).resolves.toEqual(
      { ids: ['det-1'], dropped: [] },
    );
    // The lookup must not filter on isActive — deactivation pauses a detector,
    // it does not unconfigure it.
    expect(prisma.customDetector.findMany).toHaveBeenCalledWith({
      where: { OR: [{ id: { in: ['det-1'] } }, { key: { in: ['det-1'] } }] },
      select: { id: true, key: true, pipelineSchema: true },
    });
  });

  it('rewrites key-valued selections to canonical detector IDs', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      { id: 'det-1', key: 'nsfw_image_detection' },
    ]);

    const config: Record<string, unknown> = {
      custom_detectors: ['nsfw_image_detection', 'det-1'],
    };
    await service.sanitizeSourceConfigDetectors(config);

    expect(config.custom_detectors).toEqual(['det-1']);
  });

  it('drops detectors[] CUSTOM entries whose detector was deleted', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      { id: 'det-1', key: 'alpha' },
    ]);

    const config: Record<string, unknown> = {
      detectors: [
        { type: 'PII', enabled: true },
        { type: 'CUSTOM', enabled: true, custom_detector_key: 'alpha' },
        { type: 'CUSTOM', enabled: true, custom_detector_key: 'gone' },
      ],
    };
    await service.sanitizeSourceConfigDetectors(config);

    expect(config.detectors).toEqual([
      { type: 'PII', enabled: true },
      { type: 'CUSTOM', enabled: true, custom_detector_key: 'alpha' },
    ]);
  });

  it('returns conflict when detector key already exists on create', async () => {
    const { service, prisma } = createService();
    prisma.customDetector.create.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.create({
        name: 'Duplicate key detector',
        key: 'cust_duplicate',
        pipelineSchema: {
          type: 'REGEX',
          patterns: { x: { pattern: '\\d+' } },
        },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('builds runtime custom detector payloads in requested order', async () => {
    const { service, prisma } = createService();

    const regexSchema = {
      type: 'REGEX',
      patterns: { x: { pattern: '\\d+', description: 'digits' } },
    };
    const gliner2Schema = {
      type: 'GLINER2',
      entities: { entity: { description: 'any entity', required: false } },
      classification: {},
    };

    prisma.customDetector.findMany.mockResolvedValue([
      {
        id: 'det-2',
        key: 'cust_second',
        name: 'Second',
        description: null,
        isActive: true,
        version: 1,
        pipelineSchema: regexSchema,
        lastTrainedAt: null,
        lastTrainingSummary: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'det-1',
        key: 'cust_first',
        name: 'First',
        description: null,
        isActive: true,
        version: 1,
        pipelineSchema: gliner2Schema,
        lastTrainedAt: null,
        lastTrainingSummary: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const payload = await service.buildRuntimeCustomDetectors([
      'det-1',
      'det-2',
    ]);

    expect(payload.map((entry) => entry.id)).toEqual(['det-1', 'det-2']);
    expect(payload[0]?.detector.type).toBe('CUSTOM');
    expect(payload[1]?.detector.enabled).toBe(true);
  });

  it('includes usage stats in list response', async () => {
    const { service, prisma } = createService();

    prisma.customDetector.findMany.mockResolvedValue([
      {
        id: 'det-usage-1',
        key: 'cust_usage_1',
        name: 'Usage Detector',
        description: null,
        isActive: true,
        version: 1,
        pipelineSchema: {
          type: 'REGEX',
          patterns: { x: { pattern: '\\d+', description: 'digits' } },
        },
        lastTrainedAt: null,
        lastTrainingSummary: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        trainingRuns: [],
        _count: { findings: 4 },
      },
    ]);

    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          detector_id: 'det-usage-1',
          source_count: 3,
          source_names: ['Source A', 'Source B'],
        },
      ])
      .mockResolvedValueOnce([
        {
          detector_id: 'det-usage-1',
          sources_with_findings_count: 2,
        },
      ]);

    const result = await service.list({ includeInactive: true });

    expect(result).toHaveLength(1);
    expect(result[0]?.sourcesUsingCount).toBe(3);
    expect(result[0]?.sourcesWithFindingsCount).toBe(2);
    expect(result[0]?.recentSourceNames).toEqual(['Source A', 'Source B']);
  });

  it('trains GLiNER2 pipeline detector with GLINER2_PIPELINE strategy', async () => {
    const { service, prisma } = createService();

    const pipelineSchema = {
      type: 'GLINER2',
      entities: {
        order_id: { description: 'Order ID like ORD-123', required: true },
        amount: { description: 'Monetary value like 50€', required: false },
      },
      classification: {
        intent: { labels: ['refund', 'question'], multi_label: false },
      },
      validation: { confidence_threshold: 0.8, rules: [] },
    };

    prisma.customDetector.findUnique.mockResolvedValue({
      id: 'det-1',
      key: 'cust_pipeline',
      name: 'Pipeline Detector',
      description: null,
      isActive: true,
      version: 1,
      pipelineSchema,
      lastTrainedAt: null,
      lastTrainingSummary: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    prisma.customDetectorTrainingRun.create.mockResolvedValue({
      id: 'run-1',
      customDetectorId: 'det-1',
      sourceId: null,
      status: CustomDetectorTrainingStatus.RUNNING,
      strategy: null,
      startedAt: new Date(),
      completedAt: null,
      durationMs: null,
      trainedExamples: null,
      positiveExamples: null,
      negativeExamples: null,
      metrics: null,
      modelArtifactPath: null,
      configHash: null,
      errorMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    prisma.customDetectorTrainingRun.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({
          id: 'run-1',
          customDetectorId: 'det-1',
          sourceId: null,
          status: data.status,
          strategy: data.strategy,
          startedAt: new Date(),
          completedAt: new Date(),
          durationMs: 12,
          trainedExamples: data.trainedExamples,
          positiveExamples: data.positiveExamples,
          negativeExamples: data.negativeExamples,
          metrics: data.metrics,
          modelArtifactPath: data.modelArtifactPath,
          configHash: data.configHash,
          errorMessage: data.errorMessage,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
    );

    prisma.customDetector.update.mockResolvedValue({});
    prisma.customDetectorTrainingExample.findMany.mockResolvedValue([]);

    const run = await service.train('det-1', {});

    // train() returns RUNNING immediately — background training is async (void)
    expect(run.status).toBe(CustomDetectorTrainingStatus.RUNNING);
    expect(prisma.customDetectorTrainingRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customDetectorId: 'det-1',
          status: CustomDetectorTrainingStatus.RUNNING,
        }),
      }),
    );
    expect(prisma.customDetectorTrainingExample.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { customDetectorId: 'det-1' } }),
    );
  });

  it('stores the pipeline schema verbatim on create and reflects it in response', async () => {
    const { service, prisma } = createService();

    const pipelineSchema = {
      type: 'REGEX',
      patterns: {
        food_mention: {
          pattern: '\\b(?:pasta|pizza|sushi|burger)\\b',
          description: 'Food keyword',
        },
      },
      validation: { confidence_threshold: 0.7, rules: [] },
    };

    let capturedPipelineSchema: unknown = null;
    prisma.customDetector.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) => {
        capturedPipelineSchema = data.pipelineSchema;
        return Promise.resolve({
          id: 'det-norm',
          key: 'food_detector',
          name: 'Food Detector',
          description: null,
          isActive: true,
          version: 1,
          pipelineSchema: data.pipelineSchema,
          lastTrainedAt: null,
          lastTrainingSummary: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          trainingRuns: [],
          _count: { findings: 0 },
        });
      },
    );

    const result = await service.create({
      name: 'Food Detector',
      key: 'food_detector',
      pipelineSchema,
    });

    expect(capturedPipelineSchema).toMatchObject({ type: 'REGEX' });
    expect(result.pipelineSchema).toMatchObject({ type: 'REGEX' });
  });

  it('throws for training history lookup on missing detector', async () => {
    const { service, prisma } = createService();
    prisma.customDetector.findUnique.mockResolvedValue(null);

    await expect(service.getTrainingHistory('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('parses CSV uploads for training examples and drops duplicates', () => {
    const { service } = createService();
    const payload = Buffer.from(
      [
        'label,text',
        'risk,"Contract has a hidden liability clause"',
        'risk,"Contract has a hidden liability clause"',
        'safe,Standard clause',
        'broken-row',
      ].join('\n'),
      'utf8',
    );

    const parsed = service.parseTrainingExamplesUpload(payload, 'training.csv');

    expect(parsed.format).toBe('csv');
    expect(parsed.importedRows).toBe(2);
    expect(parsed.skippedRows).toBe(2);
    expect(parsed.examples[0]?.label).toBe('risk');
    expect(parsed.examples[1]?.label).toBe('safe');
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });

  it('parses plain text uploads in label|text format', () => {
    const { service } = createService();
    const payload = Buffer.from(
      [
        'risk|This agreement limits liability.',
        'safe|The terms are straightforward.',
      ].join('\n'),
      'utf8',
    );

    const parsed = service.parseTrainingExamplesUpload(payload, 'training.txt');

    expect(parsed.format).toBe('txt');
    expect(parsed.importedRows).toBe(2);
    expect(parsed.skippedRows).toBe(0);
    expect(parsed.examples.map((entry) => entry.label)).toEqual([
      'risk',
      'safe',
    ]);
  });

  it('rejects xlsx uploads as an unsupported file type', () => {
    const { service } = createService();
    // The start of a zip container, which an .xlsx file is.
    const payload = Buffer.from([
      0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00,
    ]);

    expect(() =>
      service.parseTrainingExamplesUpload(payload, 'phishing_dataset.xlsx'),
    ).toThrow(/Unsupported file type/);
  });

  describe('listExamples', () => {
    it('returns every worked example when no type is given', () => {
      const { service } = createService();
      const all = service.listExamples();
      expect(all.length).toBeGreaterThan(0);
    });

    it('filters examples to a single pipeline type', () => {
      const { service } = createService();
      const text = service.listExamples('TEXT_CLASSIFICATION');
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThan(service.listExamples().length);
      for (const example of text) {
        const schema = example.pipelineSchema;
        const inner = (schema.pipeline_schema ?? schema) as {
          type?: string;
        };
        expect(inner.type).toBe('TEXT_CLASSIFICATION');
      }
    });

    it('includes a meaningful contextual LLM detector example', () => {
      const { service } = createService();
      const examples = service.listExamples('LLM');
      expect(examples).toHaveLength(1);
      const config = examples[0].pipelineSchema;
      const schema = config.pipeline_schema as Record<string, unknown>;
      expect(schema.type).toBe('LLM');
      expect(String(schema.system_prompt)).toContain('bypass');
      expect(schema).not.toHaveProperty('provider_runtime');
    });
  });

  describe('buildTypeRegistry', () => {
    it('lists every engine with when-to-use guidance and candidate models', () => {
      const { service } = createService();
      const registry = service.buildTypeRegistry();

      for (const type of [
        'REGEX',
        'GLINER2',
        'TEXT_CLASSIFICATION',
        'IMAGE_CLASSIFICATION',
        'OBJECT_DETECTION',
        'LLM',
      ]) {
        expect(registry).toContain(type);
      }
      // Candidate HuggingFace model ids harvested from the templates.
      expect(registry).toContain(
        'mrm8488/bert-tiny-finetuned-sms-spam-detection',
      );
    });
  });

  describe('TAG detectors', () => {
    const tagSchema = {
      type: 'TAG',
      label: 'Cardholder data',
      severity: 'high',
    };

    function tagRow(overrides: Record<string, unknown> = {}) {
      return {
        id: 'det-tag',
        key: 'cardholder_data',
        name: 'Cardholder Data',
        description: null,
        isActive: true,
        version: 1,
        pipelineSchema: tagSchema,
        aiProviderConfigId: null,
        lastTrainedAt: null,
        lastTrainingSummary: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        trainingRuns: [],
        _count: { findings: 0 },
        ...overrides,
      };
    }

    it('stores the schema raw rather than merging GLINER2 defaults on top', async () => {
      const { service, prisma } = createService();
      prisma.customDetector.create.mockResolvedValue(tagRow());

      const result = await service.create({
        name: 'Cardholder Data',
        key: 'cardholder_data',
        pipelineSchema: tagSchema,
      });

      expect(result.pipelineSchema).toEqual(tagSchema);
      const created = prisma.customDetector.create.mock.calls[0][0].data;
      // GLINER2 defaults (entities/classification/validation) would make a tag
      // detector look trainable and give it content-driven config it never uses.
      expect(created.pipelineSchema).toEqual(tagSchema);
    });

    it('accepts a schema with no label or severity', () => {
      const { service } = createService();
      expect(() =>
        service.validatePipelineSchema({ type: 'TAG' }),
      ).not.toThrow();
    });

    it('rejects a blank label', () => {
      const { service } = createService();
      expect(() =>
        service.validatePipelineSchema({ type: 'TAG', label: '   ' }),
      ).toThrow(BadRequestException);
    });

    it('rejects a severity outside the five levels', () => {
      const { service } = createService();
      expect(() =>
        service.validatePipelineSchema({ type: 'TAG', severity: 'urgent' }),
      ).toThrow(BadRequestException);
    });

    it('builds a runtime entry for every active tag detector', async () => {
      const { service, prisma } = createService();
      prisma.customDetector.findMany.mockResolvedValue([
        tagRow(),
        tagRow({
          id: 'det-regex',
          key: 'invoice_id',
          pipelineSchema: {
            type: 'REGEX',
            patterns: { inv: { pattern: 'INV-\\d+' } },
          },
        }),
      ]);

      const entries = await service.buildRuntimeTagDetectors();

      expect(entries).toHaveLength(1);
      expect(entries[0].key).toBe('cardholder_data');
      // The finished check goes with it: without one the CLI checks nothing.
      expect(entries[0].detector.config.pipeline_schema).toEqual({
        ...tagSchema,
        runtime_check: {
          json_schema: expect.objectContaining({ type: 'string' }),
          expects: expect.any(String),
          free_text: true,
        },
      });
    });

    it('lists switched-off tags as disabled entries, with nothing but the key', async () => {
      const { service, prisma } = createService();
      prisma.customDetector.findMany.mockResolvedValue([
        tagRow({ isActive: false }),
        { key: 'invoice_id', name: 'x', pipelineSchema: { type: 'REGEX' } },
      ]);

      expect(await service.switchedOffTags()).toEqual([
        {
          type: 'CUSTOM',
          enabled: false,
          config: {
            custom_detector_key: 'cardholder_data',
            name: expect.any(String),
            pipeline_schema: { type: 'TAG', label: 'cardholder_data' },
          },
        },
      ]);
      expect(prisma.customDetector.findMany.mock.calls[0][0].where).toEqual({
        isActive: false,
      });
    });

    it('drops a tag detector from a source selection', async () => {
      // A source can never select one, so a selection naming a tag detector is
      // stale config from before that detector was converted.
      const { service, prisma } = createService();
      prisma.customDetector.findMany.mockResolvedValue([
        { id: 'det-tag', key: 'cardholder_data', pipelineSchema: tagSchema },
        {
          id: 'det-regex',
          key: 'invoice_id',
          pipelineSchema: { type: 'REGEX', patterns: {} },
        },
      ]);

      const { ids, dropped } = await service.resolveDetectorSelections([
        'det-tag',
        'det-regex',
      ]);

      expect(ids).toEqual(['det-regex']);
      expect(dropped).toEqual(['det-tag']);
    });
  });
});
