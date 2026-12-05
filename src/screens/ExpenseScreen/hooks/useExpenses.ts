import { useCallback, useContext, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { getDocs } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import { queryOwnedByDog } from '../../../firebase/FirestoreService';
import { commitDeletePlan } from '../../../firebase/recurringExpenseWrites';
import { DogProfileContext } from '../../../context/DogProfileContext';
import { LanguageContext } from '../../../context/LanguageContext';
import { confirmDelete } from '../../../utils/confirmDelete';
import { useClearOnIdChange } from '../../../hooks/useClearOnIdChange';
import {
  DeletePlan,
  ExpenseListItem,
  ExpenseRecord,
  ExpenseView,
  applyDeleteToDocuments,
  buildExpenseView,
  isSeriesMember,
  isSeriesTemplate,
  localDateKey,
  normalizeExpense,
  planDeleteMonth,
  planDeleteOccurrence,
  planDeleteSeries,
} from '../../../utils/recurringExpenses';

export function useExpenses() {
  const [expenses, setExpenses] = useState<ExpenseListItem[]>([]);
  const [yearExpenses, setYearExpenses] = useState<ExpenseListItem[]>([]);
  const { selectedDog } = useContext(DogProfileContext);
  const { t } = useContext(LanguageContext);
  const storedRef = useRef<ExpenseRecord[]>([]);
  const requestRef = useRef(0);
  const mutationRef = useRef(0);

  const publish = useCallback((docs: ExpenseRecord[], monthIndex: number, year: number) => {
    const view: ExpenseView = buildExpenseView(docs, monthIndex, year, localDateKey(new Date()));
    setExpenses(view.monthItems);
    setYearExpenses(view.yearItems);
  }, []);

  useClearOnIdChange(selectedDog?.id, () => {
    requestRef.current += 1;
    storedRef.current = [];
    setExpenses([]);
    setYearExpenses([]);
  });

  const fetchExpenses = useCallback(async (monthIndex: number, year: number) => {
    const userId = getAuth().currentUser?.uid;
    if (!selectedDog || !userId) {
      storedRef.current = [];
      setExpenses([]);
      setYearExpenses([]);
      return;
    }
    const requestId = ++requestRef.current;
    const mutationAtStart = mutationRef.current;
    try {
      const snapshot = await getDocs(queryOwnedByDog('expenses', userId, selectedDog.id));
      if (requestId !== requestRef.current || mutationAtStart !== mutationRef.current) return;
      const docs = snapshot.docs.map((item: { id: string; data: () => unknown }) => (
        normalizeExpense(item.id, item.data())
      ));
      storedRef.current = docs;
      publish(docs, monthIndex, year);
    } catch (error) {
      console.error('Error fetching expenses:', error);
    }
  }, [publish, selectedDog]);

  const templateFor = useCallback((item: ExpenseRecord): ExpenseRecord | null => {
    if (item.recurringSourceId) {
      return storedRef.current.find((doc) => doc.id === item.recurringSourceId) ?? null;
    }
    if (isSeriesTemplate(item)) return item;
    return null;
  }, []);

  const commitPlan = useCallback(async (
    plan: DeletePlan,
    monthIndex: number,
    year: number,
    successKey: string,
  ) => {
    const userId = getAuth().currentUser?.uid;
    if (!userId) {
      Alert.alert(t('common.error'), t('alert.userNotLogged'));
      return;
    }
    mutationRef.current += 1;
    try {
      await commitDeletePlan(plan, userId);
      const next = applyDeleteToDocuments(storedRef.current, plan);
      storedRef.current = next;
      publish(next, monthIndex, year);
      mutationRef.current += 1;
      Alert.alert(t('common.success'), t(successKey));
    } catch (error) {
      console.error('Error deleting expense:', error);
      Alert.alert(t('common.error'), t('alert.failedDeleteExpense'));
    }
  }, [publish, t]);

  const handleConfirmDelete = (item: ExpenseListItem, monthIndex: number, year: number) => {
    if (!isSeriesMember(item)) {
      confirmDelete({
        title: t('alert.deleteExpense'),
        message: t('alert.deleteExpenseMsg'),
        confirmText: t('common.delete'),
        cancelText: t('common.cancel'),
        onConfirm: () => commitPlan(planDeleteOccurrence(item), monthIndex, year, 'alert.expenseDeleted'),
      });
      return;
    }

    Alert.alert(
      t('alert.deleteRecurringExpense'),
      t('alert.deleteRecurringExpenseMsg'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('alert.deleteThisOccurrence'),
          onPress: () => commitPlan(planDeleteOccurrence(item), monthIndex, year, 'alert.occurrenceDeleted'),
        },
        {
          text: t('alert.deleteWholeSeries'),
          style: 'destructive',
          onPress: () => commitPlan(
            planDeleteSeries(storedRef.current, item),
            monthIndex,
            year,
            'alert.seriesDeleted',
          ),
        },
      ],
    );
  };

  const handleDeleteAll = (monthIndex: number, year: number) => {
    if (expenses.length === 0) return;
    Alert.alert(
      t('alert.deleteAllExpenses'),
      t('alert.deleteAllExpensesMsg', { count: String(expenses.length) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.deleteAll'),
          style: 'destructive',
          onPress: () => commitPlan(
            planDeleteMonth(expenses),
            monthIndex,
            year,
            'alert.allExpensesDeleted',
          ),
        },
      ],
    );
  };

  return {
    expenses,
    yearExpenses,
    fetchExpenses,
    handleConfirmDelete,
    handleDeleteAll,
    templateFor,
  };
}
