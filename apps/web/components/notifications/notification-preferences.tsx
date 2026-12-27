"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, BellOff, BellRing, Mail, X } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type FollowableType,
  type NotificationKindPreferenceDto,
  type NotificationPreferencesDto,
} from "@workspace/api-client";
import {
  Button,
  Card,
  CardContent,
  Skeleton,
  Switch,
} from "@workspace/ui/components";
import { LoadFailed } from "@/components/load-failed";
import { SectionHeading } from "@/components/section-heading";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { cn } from "@workspace/ui/lib/utils";

const PAGE: Record<FollowableType, string> = {
  data_product: "/data-products",
  asset: "/assets",
  source: "/sources",
  workflow: "/workflows",
};

/** Off has to be seen too, on a white card. */
const SWITCH_CLASS = "data-[state=unchecked]:bg-muted-foreground/40";

/** What one person is told in this workspace, in the app and by email. */
export function NotificationPreferences() {
  const { t } = useTranslation();
  const [preferences, setPreferences] =
    React.useState<NotificationPreferencesDto | null>(null);
  const [failed, setFailed] = React.useState(false);

  const load = React.useCallback(async () => {
    setFailed(false);
    try {
      setPreferences(
        await api.notifications.notificationsControllerGetPreferences(),
      );
    } catch {
      setFailed(true);
    }
  }, []);
  React.useEffect(() => void load(), [load]);

  const saving = React.useRef<Promise<unknown>>(Promise.resolve());
  /**
   * Shows the choice at once, and takes back only this one when it was not
   * saved. One after the other, so that the last click on a switch wins.
   */
  const change = async (
    apply: (now: NotificationPreferencesDto) => NotificationPreferencesDto,
    undo: (now: NotificationPreferencesDto) => NotificationPreferencesDto,
    save: () => Promise<unknown>,
  ) => {
    setPreferences((now) => now && apply(now));
    const saved = saving.current.then(save);
    saving.current = saved.catch(() => undefined);
    try {
      await saved;
    } catch (error) {
      setPreferences((now) => now && undo(now));
      toast.error(
        await extractApiErrorMessage(
          error,
          t("notifications.preferences.saveFailed"),
        ),
      );
    }
  };

  if (failed) {
    return (
      <LoadFailed
        message={t("notifications.loadFailed")}
        onRetry={() => void load()}
      />
    );
  }
  if (!preferences) return <Skeleton className="h-96 w-full" />;

  const { kinds, follows, emailEnabled, email } = preferences;
  const topics = [...new Set(kinds.map(({ topic }) => topic))];
  const emailWorks = emailEnabled && Boolean(email);

  const setKind = (
    { kind }: NotificationKindPreferenceDto,
    channel: "app" | "email",
    on: boolean,
  ) => {
    const showAs =
      (value: boolean) =>
      (now: NotificationPreferencesDto): NotificationPreferencesDto => ({
        ...now,
        kinds: now.kinds.map((row) =>
          row.kind === kind ? { ...row, [channel]: value } : row,
        ),
      });
    return change(showAs(on), showAs(!on), () =>
      api.notifications.notificationsControllerSetPreference({
        kind,
        updateNotificationKindDto: { [channel]: on },
      }),
    );
  };

  const removeFollow = (
    follow: NotificationPreferencesDto["follows"][number],
  ) =>
    change(
      (now) => ({
        ...now,
        follows: now.follows.filter((row) => row !== follow),
      }),
      (now) => ({ ...now, follows: [...now.follows, follow] }),
      () =>
        api.notifications.notificationsControllerSetFollow({
          type: follow.subjectType,
          id: follow.subjectId,
          updateNotificationFollowDto: { level: null },
        }),
    );

  return (
    <div className="space-y-6" data-testid="notification-preferences">
      <div className="space-y-2">
        <SectionHeading
          id="notification-kinds"
          icon={BellRing}
          title={t("notifications.preferences.title")}
        />
        <p className="text-sm text-muted-foreground">
          {t("notifications.preferences.description")}
        </p>
        <p
          className="flex items-start gap-2 text-sm"
          data-testid="notification-email-status"
        >
          <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
          {!emailEnabled
            ? t("notifications.preferences.noServer")
            : email
              ? t("notifications.preferences.sentTo", { email })
              : t("notifications.preferences.noAddress")}
        </p>
      </div>

      <Card className="panel-card rounded-[6px] py-0">
        <CardContent className="p-0">
          <table className="w-full text-sm">
            {topics.map((topic) => (
              <tbody key={topic}>
                <tr className="border-y-2 border-border bg-muted/40 first:border-t-0">
                  <th
                    scope="colgroup"
                    className="px-4 py-2 text-left font-mono text-[11px] uppercase tracking-[0.14em]"
                  >
                    {t(`notifications.topics.${topic}`)}
                  </th>
                  {(["app", "email"] as const).map((channel) => (
                    <th
                      key={channel}
                      scope="col"
                      className="w-20 px-2 py-2 text-center font-mono text-[11px] uppercase tracking-[0.14em] sm:w-24"
                    >
                      {t(`notifications.preferences.${channel}`)}
                    </th>
                  ))}
                </tr>
                {kinds
                  .filter((row) => row.topic === topic)
                  .map((row) => {
                    const name = t(`notifications.kinds.${row.kind}.title`);
                    return (
                      <tr
                        key={row.kind}
                        className="border-t border-border/40 first:border-t-0"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold">{name}</p>
                          <p className="text-xs text-muted-foreground">
                            {t(`notifications.kinds.${row.kind}.hint`)}
                          </p>
                        </td>
                        <td className="px-2 py-3 text-center align-middle">
                          <Switch
                            className={SWITCH_CLASS}
                            checked={row.app}
                            onCheckedChange={(on) =>
                              void setKind(row, "app", on)
                            }
                            aria-label={t("notifications.preferences.inApp", {
                              kind: name,
                            })}
                            data-testid={`notify-app-${row.kind}`}
                          />
                        </td>
                        <td className="px-2 py-3 text-center align-middle">
                          {row.email === null || row.email === undefined ? (
                            <span className="text-xs text-muted-foreground">
                              {t("notifications.preferences.appOnly")}
                            </span>
                          ) : (
                            <Switch
                              checked={row.email}
                              onCheckedChange={(on) =>
                                void setKind(row, "email", on)
                              }
                              className={cn(
                                SWITCH_CLASS,
                                !emailWorks && "opacity-50",
                              )}
                              aria-label={t(
                                "notifications.preferences.byEmail",
                                { kind: name },
                              )}
                              data-testid={`notify-email-${row.kind}`}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            ))}
          </table>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <SectionHeading
          id="notification-follows"
          icon={Bell}
          title={t("notifications.preferences.follows")}
        />
        <p className="text-sm text-muted-foreground">
          {t("notifications.preferences.followsHint")}
        </p>
        {follows.length > 0 && (
          <Card className="panel-card rounded-[6px] py-0">
            <CardContent className="divide-y divide-border/40 p-0">
              {follows.map((follow) => (
                <FollowRow
                  key={`${follow.subjectType}/${follow.subjectId}`}
                  follow={follow}
                  onRemove={() => void removeFollow(follow)}
                />
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function FollowRow({
  follow,
  onRemove,
}: {
  follow: NotificationPreferencesDto["follows"][number];
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const muted = follow.level === "mute";
  const Icon = muted ? BellOff : BellRing;
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <Link
          href={nsPath(
            `${PAGE[follow.subjectType]}/${encodeURIComponent(follow.subjectId)}`,
          )}
          className="break-words font-semibold underline-offset-4 hover:underline"
        >
          {follow.name}
        </Link>
        <p className="text-xs text-muted-foreground">
          {t(`notifications.subjectTypes.${follow.subjectType}`)} ·{" "}
          {t(`notifications.follow.${muted ? "muted" : "following"}`)}
        </p>
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="size-8 rounded-[4px]"
        onClick={onRemove}
        aria-label={t("notifications.preferences.remove", {
          name: follow.name,
        })}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
