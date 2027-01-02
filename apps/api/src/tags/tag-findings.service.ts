import { Injectable } from '@nestjs/common';
import { ActorContextService } from '../identity/actor-context.service';
import { PrismaService } from '../prisma.service';
import { historyEntryForStorage } from '../types/finding-history';
import { HistoryEventType } from '../types/finding-history.types';

const REMOVED = 'The tag was removed by a person';

/**
 * A tag can also create a finding, and the two stay together
 * (docs/prd/tags/01-model-and-guard.md §5): a finding marked as a false
 * positive takes the tag away, and taking the tag away resolves the finding.
 */
@Injectable()
export class TagFindingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actors: ActorContextService,
  ) {}

  /**
   * After people changed the status of findings. `null`: too many to name, so
   * all findings of tags are looked at; the result is the same.
   */
  async afterStatusChange(findingIds: string[] | null): Promise<void> {
    const by = this.actors.current().ref;
    await this.prisma.$executeRaw`
      INSERT INTO tag_assignments
        (tag_id, target_type, asset_id, origin, state, set_by, created_at, updated_at)
      SELECT DISTINCT s.tag_id, 'ASSET', s.asset_id, 'PERSON', 'REJECTED', ${by}, now(), now()
        FROM findings f
        JOIN custom_detectors d ON d.id = f.custom_detector_id
         AND d.pipeline_schema ->> 'type' = 'TAG'
        JOIN tag_assignments s ON s.tag_id = d.id AND s.asset_id = f.asset_id
         AND s.target_type = 'ASSET' AND s.origin = 'SCAN'
       WHERE f.status IN ('FALSE_POSITIVE', 'IGNORED')
         AND (${findingIds === null} OR f.id = ANY(${findingIds ?? []}))
         AND NOT EXISTS (
               SELECT 1 FROM findings o
                WHERE o.custom_detector_id = f.custom_detector_id
                  AND o.asset_id = f.asset_id AND o.status = 'OPEN')
      ON CONFLICT DO NOTHING`;
    await this.prisma.$executeRaw`
      DELETE FROM tag_assignments t
       USING findings f
       WHERE t.origin = 'PERSON' AND t.state = 'REJECTED'
         AND t.target_type = 'ASSET' AND f.status = 'OPEN'
         AND f.custom_detector_id = t.tag_id AND f.asset_id = t.asset_id
         AND (${findingIds === null} OR f.id = ANY(${findingIds ?? []}))`;
  }

  /** A person took the tag away: its findings there are done. */
  async removed(tagId: string, assetId: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE findings
         SET status = 'RESOLVED'::"FindingStatus", resolved_at = now(),
             resolution_reason = ${REMOVED}, updated_at = now(),
             history = history || ${this.entry('RESOLVED', REMOVED)}::jsonb
       WHERE custom_detector_id = ${tagId} AND asset_id = ${assetId}
         AND status = 'OPEN'::"FindingStatus"`;
  }

  /** What the scan says counts again, and so does what it found. */
  async allowed(tagId: string, assetId: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE findings
         SET status = 'OPEN'::"FindingStatus", resolved_at = NULL,
             resolution_reason = NULL, updated_at = now(),
             history = history || ${this.entry('OPEN', 'The tag was allowed again')}::jsonb
       WHERE custom_detector_id = ${tagId} AND asset_id = ${assetId}
         AND (status IN ('FALSE_POSITIVE'::"FindingStatus", 'IGNORED'::"FindingStatus")
              OR (status = 'RESOLVED'::"FindingStatus" AND resolution_reason = ${REMOVED}))`;
  }

  private entry(status: 'RESOLVED' | 'OPEN', changeReason: string): string {
    return JSON.stringify([
      historyEntryForStorage({
        timestamp: new Date(),
        runnerId: 'manual',
        eventType: HistoryEventType.STATUS_CHANGED,
        status,
        changedBy: this.actors.current().ref,
        changeReason,
      }),
    ]);
  }
}
