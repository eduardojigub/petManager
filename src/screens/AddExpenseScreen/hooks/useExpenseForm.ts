import { useContext, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { addDoc, collection, getDocs, updateDoc, doc } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import { db } from '../../../firebase/Firestore';
import { queryOwnedByDog } from '../../../firebase/FirestoreService';
import { commitOccurrenceSave, commitSeriesSave } from '../../../firebase/recurringExpenseWrites';
import { DogProfileContext } from '../../../context/DogProfileContext';
import { LanguageContext } from '../../../context/LanguageContext';
import {
  ExpenseRecord,
  OccurrenceFields,
  RecurringFrequency,
  SeriesFields,
  SeriesScope,
  isRecurringFrequency,
  localDateKey,
  normalizeExpense,
  planOccurrenceSave,
  planSeriesSave,
} from '../../../utils/recurringExpenses';

export function useExpenseForm(expense: ExpenseRecord | undefined, seriesScope?: SeriesScope) {
  const { selectedDog } = useContext(DogProfileContext);
  const { t } = useContext(LanguageContext);
  const savingRef = useRef(false);

  const [expenseTitle, setExpenseTitle] = useState(expense?.title || '');
  const [amount, setAmount] = useState(
    expense?.amount !== undefined && expense?.amount !== null ? String(expense.amount) : '',
  );
  const [date, setDate] = useState(() => {
    if (!expense?.date) return new Date();
    const parsed = new Date(expense.date);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  });
  const [type, setType] = useState(expense?.type || '');
  const [recurring, setRecurring] = useState(expense?.recurring || false);
  const [recurringFrequency, setRecurringFrequency] = useState<RecurringFrequency>(
    isRecurringFrequency(expense?.recurringFrequency) ? expense.recurringFrequency : 'monthly',
  );

  const handleAmountChange = (value: string) => {
    let cleaned = value.replace(/[^0-9.]/g, '');
    const [integerPart, decimalPart] = cleaned.split('.');
    if (integerPart === '' && cleaned === '.') { setAmount('0.'); return; }
    if (cleaned.split('.').length > 2) return;
    const limitedDecimal = decimalPart ? decimalPart.substring(0, 2) : '';
    const formattedInteger = integerPart ? integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
    setAmount(decimalPart !== undefined ? `${formattedInteger}.${limitedDecimal}` : formattedInteger);
  };

  const handleSave = async (onSuccess: (addedExpense?: ExpenseRecord) => void) => {
    if (savingRef.current) return;
    if (!type) { Alert.alert(t('common.error'), t('alert.selectType')); return; }
    if (!expenseTitle.trim()) { Alert.alert(t('common.error'), t('alert.addTitle')); return; }
    if (!amount) { Alert.alert(t('common.error'), t('alert.addAmount')); return; }

    const parsedAmount = parseFloat(amount.replace(/,/g, ''));
    if (!Number.isFinite(parsedAmount)) { Alert.alert(t('common.error'), t('alert.addAmount')); return; }

    const userId = getAuth().currentUser?.uid;
    if (!userId) { Alert.alert(t('common.error'), t('alert.userNotLogged')); return; }

    const dogId = expense?.dogId || selectedDog?.id;
    if (!dogId) { Alert.alert(t('common.error'), t('alert.failedSaveExpense')); return; }

    const fields = {
      title: expenseTitle.trim(),
      amount: parsedAmount,
      type,
      date: date.toISOString(),
      dateKey: localDateKey(date),
      dogId,
      userId,
    };

    savingRef.current = true;
    try {
      if (!expense) {
        const created = await createExpense(fields, recurring, recurring ? recurringFrequency : null);
        onSuccess(created);
        return;
      }
      if (seriesScope === 'occurrence') {
        await saveOccurrence(expense, fields, userId);
      } else if (seriesScope === 'series') {
        await saveSeries(expense, fields, recurring, recurringFrequency);
      } else {
        await updateDoc(doc(db, 'expenses', expense.id), {
          title: fields.title,
          amount: fields.amount,
          type: fields.type,
          date: fields.date,
          dogId,
          userId,
          recurring,
          recurringFrequency: recurring ? recurringFrequency : null,
        });
      }
      onSuccess();
    } catch (error) {
      console.error('Error saving expense', error);
      Alert.alert(t('common.error'), t('alert.failedSaveExpense'));
    } finally {
      savingRef.current = false;
    }
  };

  return {
    expenseTitle, setExpenseTitle, amount, handleAmountChange, date, setDate,
    type, setType, recurring, setRecurring, recurringFrequency, setRecurringFrequency,
    handleSave, t, seriesScope,
  };
}

async function createExpense(
  fields: OccurrenceFields,
  recurring: boolean,
  recurringFrequency: RecurringFrequency | null,
): Promise<ExpenseRecord> {
  const payload = {
    title: fields.title,
    amount: fields.amount,
    type: fields.type,
    date: fields.date,
    dogId: fields.dogId,
    userId: fields.userId,
    recurring,
    recurringFrequency,
  };
  const docRef = await addDoc(collection(db, 'expenses'), payload);
  return { ...payload, id: docRef.id };
}

async function saveOccurrence(expense: ExpenseRecord, fields: OccurrenceFields, userId: string): Promise<void> {
  const plan = planOccurrenceSave(expense, fields);
  if (!plan) throw new Error('This expense is not part of a series');
  await commitOccurrenceSave(plan, userId);
}

async function saveSeries(
  expense: ExpenseRecord,
  fields: OccurrenceFields,
  recurring: boolean,
  frequency: RecurringFrequency,
): Promise<void> {
  const snapshot = await getDocs(queryOwnedByDog('expenses', fields.userId, fields.dogId));
  const docs = snapshot.docs.map((item: { id: string; data: () => unknown }) => normalizeExpense(item.id, item.data()));
  const seriesFields: SeriesFields = {
    title: fields.title,
    amount: fields.amount,
    type: fields.type,
    date: fields.date,
    dogId: fields.dogId,
    userId: fields.userId,
    recurring,
    frequency,
  };
  const plan = planSeriesSave(docs, expense, seriesFields);
  if (!plan.templateUpdate && plan.instanceUpdates.length === 0) {
    throw new Error('Recurring series was not found');
  }
  await commitSeriesSave(plan);
}
