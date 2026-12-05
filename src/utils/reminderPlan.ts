import { parseTimeString } from './timeFormatting';

export type TranslateFn = (key: string, params?: Record<string, string>) => string;

export interface ReminderContent {
  title: string;
  body: string;
}

export interface HealthReminderFields {
  type: string;
  description: string;
  extraInfo: string;
  reminderDays: number;
}

export interface ScheduleReminderFields {
  type: string;
  description: string;
  reminderMinutes: number;
}

export const SCHEDULE_REMINDER_OPTIONS: { key: string; minutes: number }[] = [
  { key: 'add.atTime', minutes: 0 },
  { key: 'add.15min', minutes: 15 },
  { key: 'add.1hour', minutes: 60 },
  { key: 'add.3hours', minutes: 180 },
  { key: 'add.1day', minutes: 1440 },
  { key: 'add.3days', minutes: 4320 },
];

export function healthReminderTrigger(dueDate: Date, reminderDays: number): Date {
  const reminderDate = new Date(dueDate.getTime() - reminderDays * 24 * 60 * 60 * 1000);
  reminderDate.setHours(9, 0, 0, 0);
  return reminderDate;
}

export function scheduleTriggerFromDate(selectedDateTime: Date, reminderMinutes: number): Date {
  return new Date(selectedDateTime.getTime() - reminderMinutes * 60 * 1000);
}

export function scheduleDateTimeFromStored(date: string, time: string): Date | null {
  const parsed = Date.parse(`${date}T00:00:00`);
  if (Number.isNaN(parsed)) return null;

  const selected = new Date(parsed);
  const clock = parseTimeString(time);
  const hours = clock.getHours();
  const minutes = clock.getMinutes();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;

  selected.setHours(hours, minutes, 0, 0);
  if (Number.isNaN(selected.getTime())) return null;
  return selected;
}

export function scheduleTriggerFromStored(
  date: string,
  time: string,
  reminderMinutes: number,
): Date | null {
  const selected = scheduleDateTimeFromStored(date, time);
  if (!selected) return null;
  return scheduleTriggerFromDate(selected, reminderMinutes);
}

export function buildHealthReminderContent(
  t: TranslateFn,
  record: HealthReminderFields,
  dogName: string,
): ReminderContent {
  return {
    title: t('notification.reminder', { type: record.type }),
    body: t('notification.body', {
      description: record.extraInfo || record.description || record.type,
      name: dogName,
      count: String(record.reminderDays),
    }),
  };
}

export function buildScheduleReminderContent(
  t: TranslateFn,
  schedule: ScheduleReminderFields,
): ReminderContent {
  const reminderLabel = SCHEDULE_REMINDER_OPTIONS.find(
    (option) => option.minutes === schedule.reminderMinutes,
  );
  const reminderText = reminderLabel ? t(reminderLabel.key) : '';
  const body = schedule.reminderMinutes === 0
    ? `${t('add.atTime')}: ${schedule.description}`
    : `${schedule.description} - ${reminderText}`;

  return {
    title: `${schedule.type} ${t('add.reminder')}`,
    body,
  };
}
