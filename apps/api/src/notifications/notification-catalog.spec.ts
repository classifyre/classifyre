import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotificationEvent } from '../types/notification.types';
import {
  EVENT_KINDS,
  NOTIFICATION_KIND_IDS,
  NOTIFICATION_REASONS,
  NOTIFICATION_TOPICS,
  reasonSentence,
} from './notification-catalog';

const web = (language: string) =>
  JSON.parse(
    readFileSync(join(__dirname, `../../../web/i18n/${language}.json`), 'utf8'),
  ) as {
    notifications: Record<'kinds' | 'topics' | 'reasons', object>;
  };

describe('notification catalogue', () => {
  it('has an event for every kind, and a kind for every event', () => {
    expect(new Set(Object.values(EVENT_KINDS))).toEqual(
      new Set(NOTIFICATION_KIND_IDS),
    );
    expect(Object.keys(EVENT_KINDS).sort()).toEqual(
      Object.values(NotificationEvent).sort(),
    );
  });

  it.each(['en', 'de'])('is named in the web app (%s)', (language) => {
    const { kinds, topics, reasons } = web(language).notifications;
    expect(Object.keys(kinds).sort()).toEqual(
      [...NOTIFICATION_KIND_IDS].sort(),
    );
    expect(Object.keys(topics).sort()).toEqual([...NOTIFICATION_TOPICS].sort());
    expect(Object.keys(reasons).sort()).toEqual(
      [...NOTIFICATION_REASONS].sort(),
    );
  });

  it('says why in a sentence', () => {
    for (const reason of [...NOTIFICATION_REASONS, null]) {
      expect(reasonSentence(reason, 'Orders')).toMatch(/^You get this .+\.$/);
    }
  });
});
