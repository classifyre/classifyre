import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import type { IdentityService } from './identity.service';
import { IDENTITY } from './identity.tokens';

const RETRY_MS = 5_000;
const MAX_ATTEMPTS = 120;

/**
 * Runs the first-tenant setup ({@link IdentityService.bootstrap}) once the
 * identity server answers, and records directory links
 * ({@link IdentityService.recordDirectoryLinks}) once it lists them. In the background: the API must not wait for the
 * identity server to boot, which on a first install takes a minute or two.
 */
@Injectable()
export class IamBootstrapService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(IamBootstrapService.name);
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private ready = false;

  constructor(@Inject(IDENTITY) private readonly identity: IdentityService) {}

  /** True once the bootstrap tenant has been verified/created in the control database. */
  isReady(): boolean {
    return this.ready;
  }

  onApplicationBootstrap(): void {
    this.attempt('Sign-in tenant setup', async () => {
      await this.identity.bootstrap();
      this.ready = true;
      this.logger.log('Sign-in tenants are set up');
    });
    // On its own: it waits for the realm setup, and nothing waits for it.
    this.attempt('Recording directory links', () =>
      this.identity.recordDirectoryLinks(),
    );
  }

  onApplicationShutdown(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  private attempt(what: string, task: () => Promise<void>, n = 1): void {
    void task().catch((error: unknown) => {
      if (n >= MAX_ATTEMPTS) {
        this.logger.error(`${what} gave up: ${String(error)}`);
        return;
      }
      this.logger.warn(`${what} not done yet (attempt ${n}): ${String(error)}`);
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.attempt(what, task, n + 1);
      }, RETRY_MS);
      this.timers.add(timer);
    });
  }
}
