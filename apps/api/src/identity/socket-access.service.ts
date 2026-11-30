import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Socket } from 'socket.io';
import type { Capability } from './capabilities';
import type { ClsPerson } from './iam-access-policy';
import type { IdentityService, Principal } from './identity.service';
import { IDENTITY } from './identity.tokens';

const RECHECK_MS = 60_000;
/** Longest a socket stays open without a check that worked. */
const UNCHECKED_MS = 2 * RECHECK_MS;

/** What an open socket was let in with, checked again every minute. */
interface Watched {
  principal: Principal;
  /** `<namespace id>` → the capabilities it joined with. */
  joined: Map<string, Set<Capability>>;
  /** When its access was last known to be right. */
  checkedAt: number;
}

/**
 * Sign-in for WebSocket connections (docs/prd §10 item 8): the same session
 * cookie or token as HTTP, sent with the handshake (`auth.token` for clients
 * that cannot send cookies), and the same capability check for the workspace
 * the socket joins.
 */
@Injectable()
export class SocketAccessService {
  private readonly logger = new Logger(SocketAccessService.name);
  private readonly watched = new WeakMap<Socket, Watched>();

  constructor(@Inject(IDENTITY) private readonly identity: IdentityService) {}

  async canJoin(
    client: Socket,
    namespaceId: string,
    capability: Capability,
  ): Promise<boolean> {
    const token: unknown = client.handshake.auth?.['token'];
    const request = {
      headers: {
        ...(client.handshake.headers as Record<string, unknown>),
        ...(typeof token === 'string' && token
          ? { authorization: `Bearer ${token}` }
          : {}),
      },
      classifyrePrincipal: client.data['classifyrePrincipal'] as
        | Principal
        | undefined,
    };
    try {
      const principal = await this.identity.authenticate(request);
      client.data['classifyrePrincipal'] = principal;
      const capabilities = await this.identity.capabilitiesIn(
        principal,
        namespaceId,
      );
      const allowed = Boolean(
        capabilities?.has('workspace.view') && capabilities.has(capability),
      );
      if (allowed && !principal.visitor) {
        this.watch(client, principal, namespaceId, capability);
      }
      return allowed;
    } catch {
      return false;
    }
  }

  /**
   * A page can stay open for days after its person left or changed groups,
   * and nothing about the socket is checked again once it has joined.
   */
  private watch(
    client: Socket,
    principal: Principal,
    namespaceId: string,
    capability: Capability,
  ): void {
    let entry = this.watched.get(client);
    if (!entry) {
      const started: Watched = {
        principal,
        joined: new Map(),
        checkedAt: Date.now(),
      };
      entry = started;
      this.watched.set(client, started);
      const timer = setInterval(
        () => void this.recheck(client, started),
        RECHECK_MS,
      );
      timer.unref?.();
      client.once('disconnect', () => clearInterval(timer));
    }
    const capabilities = entry.joined.get(namespaceId) ?? new Set();
    entry.joined.set(namespaceId, capabilities.add(capability));
  }

  /**
   * Closes the connection when the person's access is no longer what they
   * joined with. The client connects again by itself and is checked from the
   * start: someone who changed groups goes on with their new access, someone
   * who left is refused. It also closes when nothing could be checked for two
   * minutes: the identity server's last answers already count for 15 minutes
   * (MembershipService), and live updates must not outlast them. One failed
   * check does not close it.
   */
  private async recheck(client: Socket, entry: Watched): Promise<void> {
    try {
      for (const [namespaceId, joined] of entry.joined) {
        if (!(await this.unchanged(entry.principal, namespaceId, joined))) {
          client.conn.close();
          return;
        }
      }
      entry.checkedAt = Date.now();
    } catch (error) {
      this.logger.warn(`Live updates could not be checked: ${String(error)}`);
      if (Date.now() - entry.checkedAt >= UNCHECKED_MS) client.conn.close();
    }
  }

  private async unchanged(
    before: Principal,
    namespaceId: string,
    joined: ReadonlySet<Capability>,
  ): Promise<boolean> {
    const now = await this.identity.accessOf(before.sub, namespaceId);
    if ('refused' in now) return false;
    const groups = now.groupIds;
    return (
      [...joined].every((capability) => now.capabilities.has(capability)) &&
      groups.size === before.groupIds.size &&
      [...groups].every((id) => before.groupIds.has(id))
    );
  }

  /**
   * The signed-in person behind a socket that {@link canJoin} let in, with
   * their groups and the groups above them; null for visitors.
   */
  async person(client: Socket): Promise<ClsPerson | null> {
    const principal = client.data['classifyrePrincipal'] as
      | Principal
      | undefined;
    if (!principal || principal.visitor) return null;
    if (!principal.actor.id?.startsWith('user:')) return null;
    return {
      actorRef: principal.actor.id,
      groupIds: await this.identity.groupLineage(principal),
    };
  }
}
