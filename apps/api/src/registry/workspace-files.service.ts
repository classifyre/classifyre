import { Injectable } from '@nestjs/common';
import type { StoredPlace } from '../storage/storage.service';

/** A workspace that goes, as its files are named after it in three ways. */
export interface GoneWorkspace {
  id: string;
  schemaName: string;
  sourceIds: string[];
  /** Where it kept files and results, read while its database is still there. */
  places: StoredPlace[];
}

export type WorkspaceFilesCleaner = (workspace: GoneWorkspace) => Promise<void>;

/**
 * What a workspace keeps outside its database: uploads, results of workflows,
 * scan logs. Every service that stores files for a workspace registers here
 * how they are deleted, so that deleting a workspace or a tenant leaves none
 * behind. `workspace-files.service.spec.ts` fails for one that does not.
 */
@Injectable()
export class WorkspaceFilesService {
  private readonly cleaners = new Map<string, WorkspaceFilesCleaner>();

  register(what: string, cleaner: WorkspaceFilesCleaner): void {
    this.cleaners.set(what, cleaner);
  }

  /**
   * Deletes all of it, and throws when some stayed: the caller then keeps its
   * record of the workspace, without which nobody would find them again.
   */
  async deleteAll(workspace: GoneWorkspace): Promise<void> {
    const failed: string[] = [];
    for (const [what, cleaner] of this.cleaners) {
      await cleaner(workspace).catch((error: unknown) =>
        failed.push(`${what}: ${String(error)}`),
      );
    }
    if (failed.length) {
      throw new Error(
        `Files of workspace ${workspace.schemaName} could not be deleted (${failed.join('; ')})`,
      );
    }
  }
}
