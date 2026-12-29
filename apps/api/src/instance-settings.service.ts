import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { MaskedConfigCryptoService } from './masked-config-crypto.service';
import type { InstanceSettings, Prisma } from '@prisma/client';
import { InstanceSettingsResponseDto } from './dto/instance-settings-response.dto';
import { UpdateInstanceSettingsDto } from './dto/update-instance-settings.dto';
import { parseIncidentRules } from './incidents/incident-rules';

const INSTANCE_SETTINGS_ID = 1;

const isInstanceTokenSet =
  process.env.HF_TOKEN_INSTANCE_SET === '1' ||
  process.env.HF_TOKEN_INSTANCE_SET === 'true';

@Injectable()
export class InstanceSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: MaskedConfigCryptoService,
  ) {}

  private toResponse(settings: InstanceSettings): InstanceSettingsResponseDto {
    return {
      id: settings.id,
      mcpEnabled: settings.mcpEnabled,
      certifiedNeedsGovernedInputs: settings.certifiedNeedsGovernedInputs,
      incidentRules: parseIncidentRules(settings.incidentRules),
      language: settings.language,
      timezone: settings.timezone,
      timeFormat: settings.timeFormat,
      aiProviderConfigId: settings.aiProviderConfigId,
      agentAiProviderConfigId: settings.agentAiProviderConfigId,
      hfTokenSet: !!settings.hfTokenEnc,
      hfTokenInstanceSet: isInstanceTokenSet,
      createdAt: settings.createdAt,
      updatedAt: settings.updatedAt,
    };
  }

  private async ensureSingleton(): Promise<InstanceSettings> {
    return this.prisma.instanceSettings.upsert({
      where: { id: INSTANCE_SETTINGS_ID },
      create: {
        id: INSTANCE_SETTINGS_ID,
        mcpEnabled: true,
        language: 'AUTOMATIC',
        timezone: 'AUTOMATIC',
        timeFormat: 'AUTOMATIC',
      },
      update: {},
    });
  }

  async getSettings(): Promise<InstanceSettingsResponseDto> {
    const settings = await this.ensureSingleton();
    return this.toResponse(settings);
  }

  async updateSettings(
    updateDto: UpdateInstanceSettingsDto,
  ): Promise<InstanceSettingsResponseDto> {
    const current = await this.ensureSingleton();

    const rawTimezone = updateDto.timezone?.trim();
    if (updateDto.timezone !== undefined && !rawTimezone) {
      throw new BadRequestException('timezone cannot be empty');
    }
    const timezone = rawTimezone;

    let aiProviderConfigUpdate: Prisma.InstanceSettingsUpdateInput | null =
      null;
    if (updateDto.aiProviderConfigId !== undefined) {
      const targetId = updateDto.aiProviderConfigId?.trim() || null;
      if (targetId) {
        const exists = await this.prisma.aiProviderConfig.findUnique({
          where: { id: targetId },
          select: { id: true },
        });
        if (!exists) {
          throw new BadRequestException(
            `AI provider config "${targetId}" does not exist`,
          );
        }
        aiProviderConfigUpdate = {
          aiProviderConfig: { connect: { id: targetId } },
        };
      } else {
        aiProviderConfigUpdate = {
          aiProviderConfig: { disconnect: true },
        };
      }
    }

    let agentAiProviderConfigUpdate: Prisma.InstanceSettingsUpdateInput | null =
      null;
    if (updateDto.agentAiProviderConfigId !== undefined) {
      const targetId = updateDto.agentAiProviderConfigId?.trim() || null;
      if (targetId) {
        const exists = await this.prisma.aiProviderConfig.findUnique({
          where: { id: targetId },
          select: { id: true },
        });
        if (!exists) {
          throw new BadRequestException(
            `AI provider config "${targetId}" does not exist`,
          );
        }
        agentAiProviderConfigUpdate = {
          agentAiProviderConfig: { connect: { id: targetId } },
        };
      } else {
        agentAiProviderConfigUpdate = {
          agentAiProviderConfig: { disconnect: true },
        };
      }
    }

    const data: Prisma.InstanceSettingsUpdateInput = {
      ...(updateDto.mcpEnabled !== undefined
        ? { mcpEnabled: updateDto.mcpEnabled }
        : {}),
      ...(updateDto.certifiedNeedsGovernedInputs !== undefined
        ? {
            certifiedNeedsGovernedInputs:
              updateDto.certifiedNeedsGovernedInputs,
          }
        : {}),
      ...(updateDto.incidentRules !== undefined
        ? {
            incidentRules: {
              ...parseIncidentRules(
                updateDto.incidentRules,
                parseIncidentRules(current.incidentRules),
              ),
            },
          }
        : {}),
      ...(updateDto.language !== undefined
        ? { language: updateDto.language }
        : {}),
      ...(timezone !== undefined ? { timezone } : {}),
      ...(updateDto.timeFormat !== undefined
        ? { timeFormat: updateDto.timeFormat }
        : {}),
      ...(aiProviderConfigUpdate ?? {}),
      ...(agentAiProviderConfigUpdate ?? {}),
      ...(updateDto.hfToken !== undefined
        ? {
            hfTokenEnc:
              updateDto.hfToken && updateDto.hfToken.length > 0
                ? this.crypto.encryptString(updateDto.hfToken)
                : null,
          }
        : {}),
    };

    const settings = await this.prisma.instanceSettings.update({
      where: { id: INSTANCE_SETTINGS_ID },
      data,
    });

    return this.toResponse(settings);
  }

  async getUserHfToken(): Promise<string | null> {
    if (isInstanceTokenSet) {
      return null;
    }
    const settings = await this.ensureSingleton();
    if (!settings.hfTokenEnc) {
      return null;
    }
    return this.crypto.decryptString(settings.hfTokenEnc);
  }
}
