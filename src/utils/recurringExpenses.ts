/**
 * Recurring expenses stay compatible with documents already stored.
 *
 * The series is the original expense (`recurring` + `recurringFrequency`).
 * Rows created from it keep `recurringSourceId`. Dates the user removed are
 * listed on the series as `excludedOccurrenceDates`. An occurrence edited on
 * its own sets `seriesOverride`, and a later series edit leaves it alone.
 *
 * Dates with no document are calculated on device. Future dates are forecasts
 * and are not written. Opening a month does not insert rows, so it cannot
 * duplicate them.
 */

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';
export type SeriesScope = 'occurrence' | 'series';

export interface ExpenseRecord {
  id: string;
  title: string;
  amount: number;
  type: string;
  date: string;
  dogId: string;
  userId?: string;
  recurring?: boolean;
  recurringFrequency?: RecurringFrequency | null;
  recurringSourceId?: string;
  occurrenceDate?: string;
  excludedOccurrenceDates?: string[];
  seriesOverride?: boolean;
  projected?: boolean;
}

export interface ExpenseListItem extends ExpenseRecord {
  isForecast: boolean;
  displayFrequency: RecurringFrequency | null;
}

export interface ExpenseView {
  monthItems: ExpenseListItem[];
  yearItems: ExpenseListItem[];
}

export interface Exclusion {
  templateId: string;
  dateKey: string;
}

export interface DeletePlan {
  deleteIds: string[];
  exclusions: Exclusion[];
}

export interface OccurrenceSavePlan {
  mode: 'create' | 'update';
  id: string;
  data: Record<string, unknown>;
  exclusion?: Exclusion;
}

export interface SeriesSavePlan {
  templateUpdate?: { id: string; data: Record<string, unknown> };
  instanceUpdates: { id: string; data: Record<string, unknown> }[];
}

export interface OccurrenceFields {
  title: string;
  amount: number;
  type: string;
  date: string;
  dateKey: string;
  dogId: string;
  userId: string;
}

export interface SeriesFields {
  title: string;
  amount: number;
  type: string;
  date: string;
  dogId: string;
  userId: string;
  recurring: boolean;
  frequency: RecurringFrequency;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const PROJECTION_WINDOW_MONTHS = 40 * 12;

export function isRecurringFrequency(value: unknown): value is RecurringFrequency {
  return value === 'weekly' || value === 'monthly' || value === 'yearly';
}

export function finiteAmount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function isDateKey(value: string): boolean {
  const match = DATE_KEY.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= lastDayOfMonth(year, month - 1);
}

export function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function formatDateKey(year: number, monthIndex: number, day: number): string {
  const month = String(monthIndex + 1).padStart(2, '0');
  const dayText = String(day).padStart(2, '0');
  return `${year}-${month}-${dayText}`;
}

export function localDateKey(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

export function dateKeyFromIso(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return localDateKey(date);
}

export function isoAtNoonFromKey(dateKey: string): string {
  const match = DATE_KEY.exec(dateKey);
  if (!match) return '';
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0).toISOString();
}

export function occurrenceDateKey(expense: { occurrenceDate?: string; date?: string }): string {
  if (expense.occurrenceDate && isDateKey(expense.occurrenceDate)) return expense.occurrenceDate;
  if (typeof expense.date === 'string' && expense.date) return dateKeyFromIso(expense.date);
  return '';
}

export function isSeriesTemplate(expense: ExpenseRecord): boolean {
  return Boolean(
    expense.recurring
    && !expense.projected
    && !expense.recurringSourceId
    && isRecurringFrequency(expense.recurringFrequency),
  );
}

export function isSeriesMember(expense: Pick<ExpenseRecord, 'projected' | 'recurringSourceId' | 'recurring' | 'recurringFrequency'>): boolean {
  if (expense.projected || expense.recurringSourceId) return true;
  return isSeriesTemplate(expense as ExpenseRecord);
}

export function isStoredExpenseId(id: string | undefined): boolean {
  return Boolean(id) && !id!.startsWith('virtual_');
}

export function recurringInstanceId(seriesId: string, dateKey: string): string {
  return `recurring_${seriesId}_${dateKey}`;
}

export function occurrenceDatesInMonth(
  anchorKey: string,
  frequency: RecurringFrequency,
  year: number,
  monthIndex: number,
): string[] {
  if (!isDateKey(anchorKey)) return [];
  if (frequency === 'weekly') return weeklyDates(anchorKey, year, monthIndex);
  if (frequency === 'monthly') {
    const key = monthlyDate(anchorKey, year, monthIndex);
    return key ? [key] : [];
  }
  if (frequency === 'yearly') {
    const key = yearlyDate(anchorKey, year, monthIndex);
    return key ? [key] : [];
  }
  return [];
}

export function normalizeExpense(id: string, raw: unknown): ExpenseRecord {
  const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const occurrenceDate = typeof data.occurrenceDate === 'string' && isDateKey(data.occurrenceDate)
    ? data.occurrenceDate
    : undefined;
  const excluded = Array.isArray(data.excludedOccurrenceDates)
    ? data.excludedOccurrenceDates.filter((value): value is string => typeof value === 'string' && isDateKey(value))
    : undefined;
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    amount: finiteAmount(data.amount),
    type: typeof data.type === 'string' ? data.type : '',
    date: typeof data.date === 'string' ? data.date : '',
    dogId: typeof data.dogId === 'string' ? data.dogId : '',
    userId: typeof data.userId === 'string' ? data.userId : undefined,
    recurring: data.recurring === true,
    recurringFrequency: isRecurringFrequency(data.recurringFrequency) ? data.recurringFrequency : null,
    recurringSourceId: typeof data.recurringSourceId === 'string' ? data.recurringSourceId : undefined,
    occurrenceDate,
    excludedOccurrenceDates: excluded,
    seriesOverride: data.seriesOverride === true,
  };
}

export function buildExpenseView(
  docs: readonly ExpenseRecord[],
  monthIndex: number,
  year: number,
  todayKey: string,
): ExpenseView {
  const records = storedRecords(docs);
  const hidden = hiddenDocumentIds(records);
  const templates = records.filter(isSeriesTemplate);
  const templateMap = new Map(templates.map((template) => [template.id, template]));
  const projections: ExpenseListItem[] = [];
  for (const template of templates) {
    for (let month = 0; month < 12; month += 1) {
      projections.push(...projectMonth(template, year, month, todayKey, hidden, records));
    }
  }

  const storedItems = records
    .filter((doc) => !hidden.has(doc.id))
    .map((doc) => decorate(doc, templateMap, todayKey));

  const monthItems = [
    ...storedItems.filter((item) => isInMonth(occurrenceDateKey(item), year, monthIndex)),
    ...projections.filter((item) => isInMonth(item.occurrenceDate || '', year, monthIndex)),
  ].sort(compareRecentFirst);

  const yearItems = [
    ...storedItems.filter((item) => isInYear(occurrenceDateKey(item), year)),
    ...projections,
  ].sort(compareRecentFirst);

  return { monthItems, yearItems };
}

/** Stored rows plus calculated occurrences up to today. Forecasts stay out of the file. */
export function listExpensesForExport(docs: readonly ExpenseRecord[], todayKey: string): ExpenseRecord[] {
  const records = storedRecords(docs);
  const hidden = hiddenDocumentIds(records);
  const stored = records.filter((doc) => !hidden.has(doc.id));
  const extras: ExpenseRecord[] = [];
  if (!isDateKey(todayKey)) return stored.sort(compareOldestFirst);

  for (const template of records.filter(isSeriesTemplate)) {
    const anchorKey = occurrenceDateKey(template);
    if (!anchorKey) continue;
    eachMonth(projectionStartKey(anchorKey, todayKey), todayKey, (year, monthIndex) => {
      for (const item of projectMonth(template, year, monthIndex, todayKey, hidden, records)) {
        if (!item.isForecast) extras.push(item);
      }
    });
  }
  return [...stored, ...extras].sort(compareOldestFirst);
}

export function splitTotals(items: readonly { amount?: unknown; isForecast?: boolean }[]): {
  realized: number;
  forecast: number;
} {
  let realized = 0;
  let forecast = 0;
  for (const item of items) {
    const amount = finiteAmount(item.amount);
    if (item.isForecast) forecast = addMoney(forecast, amount);
    else realized = addMoney(realized, amount);
  }
  return { realized, forecast };
}

export function planDeleteOccurrence(item: ExpenseRecord): DeletePlan {
  const dateKey = occurrenceDateKey(item);
  if (item.projected && item.recurringSourceId) {
    return { deleteIds: [], exclusions: dateKey ? [{ templateId: item.recurringSourceId, dateKey }] : [] };
  }
  if (isSeriesTemplate(item)) {
    return { deleteIds: [], exclusions: dateKey ? [{ templateId: item.id, dateKey }] : [] };
  }
  if (item.recurringSourceId && isStoredExpenseId(item.id)) {
    return {
      deleteIds: [item.id],
      exclusions: dateKey ? [{ templateId: item.recurringSourceId, dateKey }] : [],
    };
  }
  if (isStoredExpenseId(item.id) && !item.projected) return { deleteIds: [item.id], exclusions: [] };
  return { deleteIds: [], exclusions: [] };
}

export function planDeleteSeries(docs: readonly ExpenseRecord[], item: ExpenseRecord): DeletePlan {
  const seriesId = item.recurringSourceId || (isSeriesTemplate(item) ? item.id : '');
  if (!seriesId) {
    return planDeleteOccurrence(item);
  }
  const deleteIds: string[] = [];
  for (const doc of docs) {
    if (doc.projected || !isStoredExpenseId(doc.id)) continue;
    if (doc.id === seriesId || doc.recurringSourceId === seriesId) deleteIds.push(doc.id);
  }
  return { deleteIds, exclusions: [] };
}

export function planDeleteMonth(items: readonly ExpenseRecord[]): DeletePlan {
  const deleteIds: string[] = [];
  const exclusions: Exclusion[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const plan = planDeleteOccurrence(item);
    for (const id of plan.deleteIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      deleteIds.push(id);
    }
    exclusions.push(...plan.exclusions);
  }
  return { deleteIds, exclusions };
}

export function planOccurrenceSave(expense: ExpenseRecord, fields: OccurrenceFields): OccurrenceSavePlan | null {
  const payload = {
    title: fields.title,
    amount: finiteAmount(fields.amount),
    type: fields.type,
    date: fields.date,
    dogId: fields.dogId,
    userId: fields.userId,
    recurring: false,
    recurringFrequency: null,
    seriesOverride: true,
  };

  if (expense.projected && expense.recurringSourceId) {
    const originalKey = occurrenceDateKey(expense);
    return {
      mode: 'create',
      id: recurringInstanceId(expense.recurringSourceId, fields.dateKey),
      data: {
        ...payload,
        recurringSourceId: expense.recurringSourceId,
        occurrenceDate: fields.dateKey,
      },
      exclusion: fields.dateKey !== originalKey && originalKey
        ? { templateId: expense.recurringSourceId, dateKey: originalKey }
        : undefined,
    };
  }

  if (isSeriesTemplate(expense)) {
    const originalKey = occurrenceDateKey(expense);
    if (!originalKey || !isDateKey(fields.dateKey)) return null;
    return {
      mode: 'create',
      id: recurringInstanceId(expense.id, fields.dateKey),
      data: {
        ...payload,
        recurringSourceId: expense.id,
        occurrenceDate: fields.dateKey,
      },
      exclusion: { templateId: expense.id, dateKey: originalKey },
    };
  }

  if (expense.recurringSourceId && isStoredExpenseId(expense.id)) {
    const originalKey = occurrenceDateKey(expense);
    return {
      mode: 'update',
      id: expense.id,
      data: {
        ...payload,
        recurringSourceId: expense.recurringSourceId,
        occurrenceDate: fields.dateKey,
      },
      exclusion: fields.dateKey !== originalKey && originalKey
        ? { templateId: expense.recurringSourceId, dateKey: originalKey }
        : undefined,
    };
  }

  return null;
}

export function planSeriesSave(
  docs: readonly ExpenseRecord[],
  template: ExpenseRecord,
  fields: SeriesFields,
): SeriesSavePlan {
  const templateId = isSeriesTemplate(template) ? template.id : (template.recurringSourceId ?? '');
  if (!templateId || !isStoredExpenseId(templateId)) return { instanceUpdates: [] };

  const templateDoc = docs.find((doc) => doc.id === templateId && !doc.projected);
  const knownTemplate = templateDoc ?? (isSeriesTemplate(template) ? template : undefined);
  const templateUpdate = knownTemplate
    ? {
        id: templateId,
        data: {
          title: fields.title,
          amount: finiteAmount(fields.amount),
          type: fields.type,
          date: fields.date,
          dogId: knownTemplate.dogId || fields.dogId,
          userId: fields.userId,
          recurring: fields.recurring,
          recurringFrequency: fields.recurring ? fields.frequency : null,
        },
      }
    : undefined;

  const instanceUpdates = docs
    .filter((doc) =>
      doc.recurringSourceId === templateId
      && !doc.seriesOverride
      && !doc.projected
      && isStoredExpenseId(doc.id))
    .map((doc) => ({
      id: doc.id,
      data: {
        title: fields.title,
        amount: finiteAmount(fields.amount),
        type: fields.type,
        userId: fields.userId,
      },
    }));

  return { templateUpdate, instanceUpdates };
}

export function groupExclusions(exclusions: readonly Exclusion[]): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const item of exclusions) {
    if (!item.templateId || !isDateKey(item.dateKey)) continue;
    const current = grouped.get(item.templateId);
    if (!current) {
      grouped.set(item.templateId, [item.dateKey]);
      continue;
    }
    if (!current.includes(item.dateKey)) current.push(item.dateKey);
  }
  return grouped;
}

export function mergeDateKeys(current: readonly string[] | undefined, incoming: readonly string[]): string[] {
  const next = (current ?? []).filter(isDateKey);
  for (const key of incoming) {
    if (isDateKey(key) && !next.includes(key)) next.push(key);
  }
  return next;
}

export function applyDeleteToDocuments(docs: readonly ExpenseRecord[], plan: DeletePlan): ExpenseRecord[] {
  const deleted = new Set(plan.deleteIds);
  const exclusions = groupExclusions(plan.exclusions);
  return docs
    .filter((doc) => !deleted.has(doc.id))
    .map((doc) => {
      const extra = exclusions.get(doc.id);
      if (!extra) return doc;
      return { ...doc, excludedOccurrenceDates: mergeDateKeys(doc.excludedOccurrenceDates, extra) };
    });
}

function storedRecords(docs: readonly ExpenseRecord[]): ExpenseRecord[] {
  return docs.filter((doc) => !doc.projected).map(coerce);
}

function coerce(doc: ExpenseRecord): ExpenseRecord {
  return {
    ...doc,
    title: doc.title ?? '',
    amount: finiteAmount(doc.amount),
    type: doc.type ?? '',
    date: doc.date ?? '',
    dogId: doc.dogId ?? '',
    recurring: doc.recurring === true,
    recurringFrequency: isRecurringFrequency(doc.recurringFrequency) ? doc.recurringFrequency : null,
    excludedOccurrenceDates: (doc.excludedOccurrenceDates ?? []).filter(isDateKey),
    seriesOverride: doc.seriesOverride === true,
  };
}

function hiddenDocumentIds(docs: readonly ExpenseRecord[]): Set<string> {
  const hidden = new Set<string>();
  for (const template of docs) {
    if (!isSeriesTemplate(template)) continue;
    const excluded = new Set(template.excludedOccurrenceDates ?? []);
    const anchorKey = occurrenceDateKey(template);
    if (anchorKey && excluded.has(anchorKey)) hidden.add(template.id);
    for (const doc of docs) {
      if (doc.recurringSourceId !== template.id || doc.seriesOverride) continue;
      const dateKey = occurrenceDateKey(doc);
      if (dateKey && excluded.has(dateKey)) hidden.add(doc.id);
    }
  }
  return hidden;
}

function projectMonth(
  template: ExpenseRecord,
  year: number,
  monthIndex: number,
  todayKey: string,
  hidden: Set<string>,
  records: readonly ExpenseRecord[],
): ExpenseListItem[] {
  if (!isRecurringFrequency(template.recurringFrequency)) return [];
  const anchorKey = occurrenceDateKey(template);
  if (!anchorKey) return [];
  const excluded = new Set(template.excludedOccurrenceDates ?? []);
  const items: ExpenseListItem[] = [];
  for (const dateKey of occurrenceDatesInMonth(anchorKey, template.recurringFrequency, year, monthIndex)) {
    if (excluded.has(dateKey) || dateKey === anchorKey) continue;
    if (hasVisibleInstance(records, hidden, template.id, dateKey)) continue;
    items.push(makeProjection(template, dateKey, todayKey));
  }
  return items;
}

function hasVisibleInstance(
  records: readonly ExpenseRecord[],
  hidden: Set<string>,
  seriesId: string,
  dateKey: string,
): boolean {
  return records.some((doc) =>
    !hidden.has(doc.id)
    && doc.recurringSourceId === seriesId
    && occurrenceDateKey(doc) === dateKey);
}

function makeProjection(template: ExpenseRecord, dateKey: string, todayKey: string): ExpenseListItem {
  const frequency = template.recurringFrequency;
  return {
    id: `virtual_${template.id}_${dateKey}`,
    title: template.title,
    amount: finiteAmount(template.amount),
    type: template.type,
    date: isoAtNoonFromKey(dateKey),
    dogId: template.dogId,
    userId: template.userId,
    recurring: true,
    recurringFrequency: frequency,
    recurringSourceId: template.id,
    occurrenceDate: dateKey,
    projected: true,
    isForecast: Boolean(todayKey) && dateKey > todayKey,
    displayFrequency: isRecurringFrequency(frequency) ? frequency : null,
  };
}

function decorate(
  doc: ExpenseRecord,
  templates: Map<string, ExpenseRecord>,
  todayKey: string,
): ExpenseListItem {
  const frequency = displayFrequency(doc, templates);
  const dateKey = occurrenceDateKey(doc);
  const related = Boolean(doc.recurringSourceId || isSeriesTemplate(doc));
  return {
    ...doc,
    projected: false,
    displayFrequency: frequency,
    isForecast: Boolean(related && dateKey && todayKey && dateKey > todayKey),
  };
}

function displayFrequency(
  doc: ExpenseRecord,
  templates: Map<string, ExpenseRecord>,
): RecurringFrequency | null {
  if (isRecurringFrequency(doc.recurringFrequency)) return doc.recurringFrequency;
  if (!doc.recurringSourceId) return null;
  const template = templates.get(doc.recurringSourceId);
  return template && isRecurringFrequency(template.recurringFrequency) ? template.recurringFrequency : null;
}

function weeklyDates(anchorKey: string, year: number, monthIndex: number): string[] {
  const anchorNumber = dayNumber(anchorKey);
  const keys: string[] = [];
  const lastDay = lastDayOfMonth(year, monthIndex);
  for (let day = 1; day <= lastDay; day += 1) {
    const key = formatDateKey(year, monthIndex, day);
    const delta = dayNumber(key) - anchorNumber;
    if (delta >= 0 && delta % 7 === 0) keys.push(key);
  }
  return keys;
}

function monthlyDate(anchorKey: string, year: number, monthIndex: number): string | null {
  const anchor = parseKey(anchorKey);
  const anchorIndex = anchor.year * 12 + anchor.monthIndex;
  const targetIndex = year * 12 + monthIndex;
  if (targetIndex < anchorIndex) return null;
  if (targetIndex === anchorIndex) return anchorKey;
  const day = Math.min(anchor.day, lastDayOfMonth(year, monthIndex));
  return formatDateKey(year, monthIndex, day);
}

function yearlyDate(anchorKey: string, year: number, monthIndex: number): string | null {
  const anchor = parseKey(anchorKey);
  if (monthIndex !== anchor.monthIndex || year < anchor.year) return null;
  if (year === anchor.year) return anchorKey;
  const day = Math.min(anchor.day, lastDayOfMonth(year, monthIndex));
  return formatDateKey(year, monthIndex, day);
}

function parseKey(dateKey: string): { year: number; monthIndex: number; day: number } {
  const [year, month, day] = dateKey.split('-').map(Number);
  return { year, monthIndex: month - 1, day };
}

function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function isInMonth(dateKey: string, year: number, monthIndex: number): boolean {
  return dateKey.startsWith(`${year}-${String(monthIndex + 1).padStart(2, '0')}-`);
}

function isInYear(dateKey: string, year: number): boolean {
  return dateKey.startsWith(`${year}-`);
}

function eachMonth(fromKey: string, toKey: string, visit: (year: number, monthIndex: number) => void): void {
  if (!isDateKey(fromKey) || !isDateKey(toKey) || fromKey > toKey) return;
  const start = parseKey(fromKey);
  const end = parseKey(toKey);
  let year = start.year;
  let month = start.monthIndex;
  const endIndex = end.year * 12 + end.monthIndex;
  let guard = 0;
  while (year * 12 + month <= endIndex && guard < PROJECTION_WINDOW_MONTHS) {
    visit(year, month);
    month += 1;
    if (month === 12) {
      month = 0;
      year += 1;
    }
    guard += 1;
  }
}

function projectionStartKey(anchorKey: string, todayKey: string): string {
  const todayYear = Number(todayKey.slice(0, 4));
  const earliest = formatDateKey(todayYear - 40, 0, 1);
  return anchorKey > earliest ? anchorKey : earliest;
}

function addMoney(total: number, amount: number): number {
  return Math.round((total + amount) * 100) / 100;
}

function compareRecentFirst(a: ExpenseRecord, b: ExpenseRecord): number {
  return compareOldestFirst(b, a);
}

function compareOldestFirst(a: ExpenseRecord, b: ExpenseRecord): number {
  const at = Date.parse(a.date || '') || 0;
  const bt = Date.parse(b.date || '') || 0;
  if (at !== bt) return at - bt;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
