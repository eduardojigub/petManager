import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { getAuth } from '@react-native-firebase/auth';
import { loadAppTranslate } from '../context/LanguageContext';
import { getUserDocuments, updateDocument } from '../firebase/FirestoreService';
import {
  isNotificationsEnabled,
  isSchedulableTrigger,
  scheduleReminder,
} from './notificationHelper';
import {
  buildHealthReminderContent,
  buildScheduleReminderContent,
  healthReminderTrigger,
  scheduleTriggerFromStored,
  type ReminderContent,
} from './reminderPlan';

const HEALTH_RECORDS = 'healthRecords' as const;
const SCHEDULES = 'schedules' as const;
const DOG_PROFILES = 'dogProfiles' as const;

type ReminderCollection = typeof HEALTH_RECORDS | typeof SCHEDULES;

interface StoredDoc {
  id: string;
  [key: string]: unknown;
}

interface PlannedReminder {
  collectionName: ReminderCollection;
  id: string;
  notificationId: string | null;
  triggerDate: Date | null;
  content: ReminderContent | null;
}

export interface SyncResult {
  scheduledFailures: number;
}

let tail: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function readNotificationId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

async function loadCollection(collectionName: string): Promise<StoredDoc[]> {
  const docs = await getUserDocuments(collectionName);
  return docs as StoredDoc[];
}

function planHealthReminder(
  doc: StoredDoc,
  dogNames: Map<string, string>,
  t: Awaited<ReturnType<typeof loadAppTranslate>>,
): PlannedReminder {
  const notificationId = readNotificationId(doc.notificationId);
  const base: PlannedReminder = {
    collectionName: HEALTH_RECORDS,
    id: doc.id,
    notificationId,
    triggerDate: null,
    content: null,
  };
  if (doc.reminder !== true || typeof doc.dueDate !== 'string') {
    return base;
  }

  const dueDate = new Date(doc.dueDate);
  if (Number.isNaN(dueDate.getTime())) return base;

  const reminderDays = readFiniteNumber(doc.reminderDays, 3);
  const dogId = readString(doc.dogId);
  return {
    collectionName: HEALTH_RECORDS,
    id: doc.id,
    notificationId,
    triggerDate: healthReminderTrigger(dueDate, reminderDays),
    content: buildHealthReminderContent(
      t,
      {
        type: readString(doc.type),
        description: readString(doc.description),
        extraInfo: readString(doc.extraInfo),
        reminderDays,
      },
      dogNames.get(dogId) || '',
    ),
  };
}

function planScheduleReminder(
  doc: StoredDoc,
  t: Awaited<ReturnType<typeof loadAppTranslate>>,
): PlannedReminder {
  const notificationId = readNotificationId(doc.notificationId);
  const base: PlannedReminder = {
    collectionName: SCHEDULES,
    id: doc.id,
    notificationId,
    triggerDate: null,
    content: null,
  };
  if (doc.pushNotification !== true || typeof doc.date !== 'string' || typeof doc.time !== 'string') {
    return base;
  }

  const reminderMinutes = readFiniteNumber(doc.reminderMinutes, 60);
  const triggerDate = scheduleTriggerFromStored(doc.date, doc.time, reminderMinutes);
  if (!triggerDate) return base;

  return {
    collectionName: SCHEDULES,
    id: doc.id,
    notificationId,
    triggerDate,
    content: buildScheduleReminderContent(t, {
      type: readString(doc.type),
      description: readString(doc.description),
      reminderMinutes,
    }),
  };
}

async function cancelPending(notificationId: string | null): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // It already fired or was cancelled.
  }
}

async function writeNotificationId(
  collectionName: ReminderCollection,
  docId: string,
  notificationId: string | null,
): Promise<void> {
  await updateDocument(collectionName, docId, { notificationId });
}

async function clearAllNotificationIds(): Promise<void> {
  const [healthRecords, schedules] = await Promise.all([
    loadCollection(HEALTH_RECORDS),
    loadCollection(SCHEDULES),
  ]);

  const writes = [
    ...healthRecords
      .filter((doc) => readNotificationId(doc.notificationId))
      .map((doc) => writeNotificationId(HEALTH_RECORDS, doc.id, null)),
    ...schedules
      .filter((doc) => readNotificationId(doc.notificationId))
      .map((doc) => writeNotificationId(SCHEDULES, doc.id, null)),
  ];
  const results = await Promise.allSettled(writes);
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length > 0) {
    throw new Error(`Failed to clear ${failed.length} notification ids`);
  }
}

async function syncReminders(reset: boolean): Promise<SyncResult> {
  if (!(await isNotificationsEnabled())) return { scheduledFailures: 0 };
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' || !getAuth().currentUser?.uid) return { scheduledFailures: 0 };

  const t = await loadAppTranslate();
  const [healthRecords, schedules, dogs] = await Promise.all([
    loadCollection(HEALTH_RECORDS),
    loadCollection(SCHEDULES),
    loadCollection(DOG_PROFILES),
  ]);
  if (!(await isNotificationsEnabled())) return { scheduledFailures: 0 };

  // Drop stale OS notifications only after the records have loaded, so a
  // failed read does not leave the device with nothing scheduled.
  if (reset) {
    await Notifications.cancelAllScheduledNotificationsAsync();
  }

  const dogNames = new Map<string, string>();
  dogs.forEach((dog) => {
    if (typeof dog.name === 'string') dogNames.set(dog.id, dog.name);
  });

  const plans = [
    ...healthRecords.map((doc) => planHealthReminder(doc, dogNames, t)),
    ...schedules.map((doc) => planScheduleReminder(doc, t)),
  ];

  let scheduledIds = new Set<string>();
  if (!reset) {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    scheduledIds = new Set(scheduled.map((request) => request.identifier));
  }

  let scheduledFailures = 0;
  for (const plan of plans) {
    if (!(await isNotificationsEnabled())) return { scheduledFailures };

    const { content, triggerDate } = plan;
    const canSchedule = content !== null
      && triggerDate !== null
      && isSchedulableTrigger(triggerDate);
    const alreadyScheduled = !reset
      && plan.notificationId !== null
      && scheduledIds.has(plan.notificationId);
    const stillUpcoming = triggerDate !== null && triggerDate.getTime() > Date.now();

    // Keep a notification that is already on the calendar and has not fired yet,
    // including one inside the short buffer where a new one would be rejected.
    if (alreadyScheduled && stillUpcoming) continue;

    if (!canSchedule || content === null || triggerDate === null) {
      if (plan.notificationId) {
        if (!reset) await cancelPending(plan.notificationId);
        await writeNotificationId(plan.collectionName, plan.id, null);
      }
      continue;
    }

    if (plan.notificationId) await cancelPending(plan.notificationId);

    try {
      const notificationId = await scheduleReminder({
        title: content.title,
        body: content.body,
        triggerDate,
      });
      if (!notificationId) {
        if (await isNotificationsEnabled()) {
          scheduledFailures += 1;
          await writeNotificationId(plan.collectionName, plan.id, null);
        }
        continue;
      }
      try {
        await writeNotificationId(plan.collectionName, plan.id, notificationId);
      } catch (writeError) {
        await cancelPending(notificationId);
        throw writeError;
      }
    } catch (error) {
      console.warn('Could not schedule reminder', error);
      scheduledFailures += 1;
      try {
        await writeNotificationId(plan.collectionName, plan.id, null);
      } catch (writeError) {
        console.warn('Could not clear reminder id', writeError);
      }
    }
  }

  return { scheduledFailures };
}

export function disableReminders(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.setItem('notificationsEnabled', JSON.stringify(false));
    const errors: unknown[] = [];
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch (error) {
      errors.push(error);
    }
    try {
      await clearAllNotificationIds();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length > 0) {
      console.warn('Could not fully disable reminders', errors);
      throw errors[0];
    }
  });
}

export function enableReminders(): Promise<SyncResult> {
  return enqueue(async () => {
    await AsyncStorage.setItem('notificationsEnabled', JSON.stringify(true));
    return syncReminders(true);
  });
}

export async function restoreRemindersIfPermitted(): Promise<void> {
  if (!(await isNotificationsEnabled())) return;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' || !getAuth().currentUser?.uid) return;
  await enqueue(() => syncReminders(false));
}
