import {
  doc,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import { db } from './Firestore';
import {
  DeletePlan,
  OccurrenceSavePlan,
  SeriesSavePlan,
  groupExclusions,
  mergeDateKeys,
} from '../utils/recurringExpenses';

const BATCH_LIMIT = 400;

export async function commitOccurrenceSave(plan: OccurrenceSavePlan, userId: string): Promise<void> {
  if (!plan.exclusion) {
    const ref = doc(db, 'expenses', plan.id);
    if (plan.mode === 'create') await setDoc(ref, plan.data);
    else await updateDoc(ref, plan.data);
    return;
  }

  const exclusion = plan.exclusion;
  await runTransaction(db, async (transaction) => {
    const templateRef = doc(db, 'expenses', exclusion.templateId);
    const templateSnap = await transaction.get(templateRef);
    const instanceRef = doc(db, 'expenses', plan.id);
    const instanceSnap = plan.mode === 'update' ? await transaction.get(instanceRef) : null;

    if (plan.mode === 'create') transaction.set(instanceRef, plan.data);
    else if (instanceSnap?.exists()) transaction.update(instanceRef, plan.data);

    if (!templateSnap.exists()) return;
    const data = templateSnap.data() ?? {};
    const current = Array.isArray(data.excludedOccurrenceDates) ? data.excludedOccurrenceDates as string[] : [];
    transaction.update(templateRef, {
      excludedOccurrenceDates: mergeDateKeys(current, [exclusion.dateKey]),
      userId: typeof data.userId === 'string' && data.userId ? data.userId : userId,
    });
  });
}

export async function commitSeriesSave(plan: SeriesSavePlan): Promise<void> {
  const writes: { id: string; data: Record<string, unknown> }[] = [];
  if (plan.templateUpdate) writes.push(plan.templateUpdate);
  writes.push(...plan.instanceUpdates);
  if (writes.length === 0) return;

  for (let index = 0; index < writes.length; index += BATCH_LIMIT) {
    const slice = writes.slice(index, index + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const write of slice) {
      batch.update(doc(db, 'expenses', write.id), write.data);
    }
    await batch.commit();
  }
}

export async function commitDeletePlan(plan: DeletePlan, userId: string): Promise<void> {
  const exclusions = groupExclusions(plan.exclusions);
  const deleteIds = plan.deleteIds.filter((id) => id && !id.startsWith('virtual_'));
  const templateIds = Array.from(exclusions.keys());
  if (deleteIds.length === 0 && templateIds.length === 0) return;

  await runTransaction(db, async (transaction) => {
    const templateSnaps = new Map<string, Awaited<ReturnType<typeof transaction.get>>>();
    for (const templateId of templateIds) {
      templateSnaps.set(templateId, await transaction.get(doc(db, 'expenses', templateId)));
    }
    const deleteSnaps = [];
    for (const id of deleteIds) {
      deleteSnaps.push({ id, snap: await transaction.get(doc(db, 'expenses', id)) });
    }

    for (const item of deleteSnaps) {
      if (item.snap.exists()) transaction.delete(doc(db, 'expenses', item.id));
    }
    const deleted = new Set(deleteIds);
    for (const templateId of templateIds) {
      if (deleted.has(templateId)) continue;
      const snap = templateSnaps.get(templateId);
      if (!snap?.exists()) continue;
      const data = snap.data() ?? {};
      const current = Array.isArray(data.excludedOccurrenceDates) ? data.excludedOccurrenceDates as string[] : [];
      transaction.update(doc(db, 'expenses', templateId), {
        excludedOccurrenceDates: mergeDateKeys(current, exclusions.get(templateId) ?? []),
        userId: typeof data.userId === 'string' && data.userId ? data.userId : userId,
      });
    }
  });
}
