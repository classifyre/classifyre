"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type NotificationResponseDto } from "@workspace/api-client";
import { useLocalePath } from "@/lib/app-path";
import { isAppPath } from "@/lib/notification-display";

/** Notifications on screen, and what a person does with one of them. */
export function useNotificationList() {
  const router = useRouter();
  const localePath = useLocalePath();
  const [notifications, setNotifications] = useState<NotificationResponseDto[]>(
    [],
  );
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  /** What the server answered. */
  const show = useCallback(
    (answer: {
      notifications?: NotificationResponseDto[];
      total?: number;
      unreadCount?: number;
    }) => {
      setNotifications(answer.notifications ?? []);
      setTotal(answer.total ?? 0);
      setUnreadCount(answer.unreadCount ?? 0);
    },
    [],
  );

  const change = (id: string, next: Partial<NotificationResponseDto>) =>
    setNotifications((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...next } : item)),
    );
  const oneLessUnread = (item: NotificationResponseDto) => {
    if (!item.read) setUnreadCount((previous) => Math.max(0, previous - 1));
  };

  const markRead = async (item: NotificationResponseDto) => {
    try {
      await api.notifications.notificationsControllerMarkRead({ id: item.id });
      change(item.id, { read: true });
      oneLessUnread(item);
    } catch (error) {
      console.error("Failed to mark notification as read", error);
    }
  };

  const toggleImportant = async (item: NotificationResponseDto) => {
    const important = !item.important;
    try {
      await api.notifications.notificationsControllerSetImportant({
        id: item.id,
        updateNotificationImportanceDto: { important },
      });
      change(item.id, { important });
    } catch (error) {
      console.error("Failed to update notification importance", error);
    }
  };

  const dismiss = async (item: NotificationResponseDto) => {
    try {
      await api.notifications.notificationsControllerDeleteNotification({
        id: item.id,
      });
      setNotifications((previous) =>
        previous.filter(({ id }) => id !== item.id),
      );
      setTotal((previous) => Math.max(0, previous - 1));
      oneLessUnread(item);
    } catch (error) {
      console.error("Failed to delete notification", error);
    }
  };

  /** Opened is read. The page does not wait for that to be saved. */
  const open = (item: NotificationResponseDto) => {
    if (!item.read) void markRead(item);
    if (isAppPath(item.actionUrl)) router.push(localePath(item.actionUrl));
  };

  return {
    notifications,
    total,
    unreadCount,
    show,
    markRead,
    toggleImportant,
    dismiss,
    open,
  };
}
