import type {
  FollowLevel,
  NotificationFollowStateDto,
} from "@workspace/api-client";

/**
 * What a click on the bell chooses. Whoever has a part in something is told
 * without following, so they mute it and lift that again; the others follow
 * it and stop.
 */
export function nextFollowLevel({
  participant,
  receiving,
}: Pick<
  NotificationFollowStateDto,
  "participant" | "receiving"
>): FollowLevel | null {
  if (receiving) return participant ? "mute" : null;
  return participant ? null : "follow";
}
