import React, { useContext, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import {
  Container,
  ContentContainer,
  HeaderRow,
  HeaderTitle,
  HeaderSubtitle,
  MonthSelectorWrapper,
  StatsCard,
  StatsRow,
  StatCard,
  StatValue,
  StatLabel,
  TotalRow,
  TotalLine,
  TotalLabel,
  TotalValue,
  ForecastTotalValue,
  YearTotalValue,
  AddButton,
  AddButtonText,
  DeleteAllButton,
  DeleteAllButtonText,
  EmptyContainer,
  EmptyImage,
  EmptyText,
  EmptySubtext,
} from './styles';
import { LanguageContext } from '../../context/LanguageContext';
import { useFocusEffect } from '@react-navigation/native';
import { useDogProfiles } from '../../hooks/useDogProfiles';
import { useExpenses } from './hooks/useExpenses';
import DogChipSelector from '../../components/DogChipSelector';
import FilterTabs from '../../components/FilterTabs';
import ExpenseCardItem from './components/ExpenseCardItem';
import MonthSelector from '../../components/MonthSelector';
import expensesRecordsImage from '../../assets/expenseScreen.png';
import HeaderlessInset from '../../components/HeaderlessInset';
import { StackScreenProps } from '@react-navigation/stack';
import { ExpenseStackParamList } from '../../types/navigation';
import { ExpenseListItem, isSeriesMember, splitTotals } from '../../utils/recurringExpenses';

type Props = StackScreenProps<ExpenseStackParamList, 'ExpenseScreen'>;

const FILTER_TAB_KEYS = [
  { key: 'expenses.all', value: null },
  { key: 'expenses.food', value: 'Food' },
  { key: 'expenses.medical', value: 'Medical' },
  { key: 'expenses.grooming', value: 'Grooming' },
  { key: 'expenses.toys', value: 'Toys' },
  { key: 'expenses.other', value: 'Other' },
];

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

export default function ExpenseScreen({ navigation }: Props) {
  const { t } = useContext(LanguageContext);
  const { dogProfiles, selectedDog, userId, loadProfiles, handleSelectDog } = useDogProfiles();
  const {
    expenses, yearExpenses, fetchExpenses, handleConfirmDelete, handleDeleteAll, templateFor,
  } = useExpenses();
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [isManualMonthChange, setIsManualMonthChange] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      if (!isManualMonthChange) {
        const now = new Date();
        setSelectedMonthIndex(now.getMonth());
        setSelectedYear(now.getFullYear());
      }
      loadProfiles();
      fetchExpenses(selectedMonthIndex, selectedYear);
      return () => setIsManualMonthChange(false);
    }, [selectedDog, selectedMonthIndex, selectedYear, userId])
  );

  const handleMonthChange = (monthIndex: number, year: number) => {
    setSelectedMonthIndex(monthIndex);
    setSelectedYear(year);
    setIsManualMonthChange(true);
  };

  const filteredExpenses = activeFilter
    ? expenses.filter((e) => e.type === activeFilter)
    : expenses;

  const monthTotals = splitTotals(expenses);
  const yearTotals = splitTotals(yearExpenses);
  const realizedExpenses = expenses.filter((expense) => !expense.isForecast);

  const sumType = (types: string[]) => realizedExpenses
    .filter((expense) => types.includes(expense.type))
    .reduce((sum, expense) => sum + expense.amount, 0);
  const foodTotal = sumType(['Food']);
  const medicalTotal = sumType(['Medical']);
  const groomingTotal = sumType(['Grooming']);
  const otherTotal = sumType(['Toys', 'Other']);

  const openExpense = (item: ExpenseListItem) => {
    if (!isSeriesMember(item)) {
      navigation.navigate('AddExpense', { expense: item });
      return;
    }
    Alert.alert(
      t('alert.editRecurringExpense'),
      t('alert.editRecurringExpenseMsg'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('alert.editThisOccurrence'),
          onPress: () => navigation.navigate('AddExpense', { expense: item, seriesScope: 'occurrence' }),
        },
        {
          text: t('alert.editWholeSeries'),
          onPress: () => {
            const template = templateFor(item);
            navigation.navigate('AddExpense', {
              expense: template ?? item,
              seriesScope: template ? 'series' : 'occurrence',
            });
          },
        },
      ],
    );
  };

  return (
    <HeaderlessInset>
    <Container>
      <ScrollView showsVerticalScrollIndicator={false}>
        <ContentContainer>
          <HeaderRow>
            <HeaderTitle>{t('expenses.title')}</HeaderTitle>
            {expenses.length > 0 && (
              <DeleteAllButton onPress={() => handleDeleteAll(selectedMonthIndex, selectedYear)}>
                <DeleteAllButtonText>{t('common.deleteAll')}</DeleteAllButtonText>
              </DeleteAllButton>
            )}
          </HeaderRow>
          <HeaderSubtitle>
            {selectedDog ? t('expenses.subtitle', { name: selectedDog.name }) : t('expenses.subtitleEmpty')}
          </HeaderSubtitle>

          <DogChipSelector
            dogProfiles={dogProfiles}
            selectedDogId={selectedDog?.id}
            onSelectDog={handleSelectDog}
          />

          {selectedDog && (
            <>
              <MonthSelectorWrapper>
                <MonthSelector monthIndex={selectedMonthIndex} year={selectedYear} onChange={handleMonthChange} />
              </MonthSelectorWrapper>

              {expenses.length > 0 && (
                <>
                  <TotalRow>
                    <TotalLine>
                      <TotalLabel>{t('expenses.monthRealized')}</TotalLabel>
                      <TotalValue>{formatCurrency(monthTotals.realized)}</TotalValue>
                    </TotalLine>
                    <TotalLine>
                      <TotalLabel>{t('expenses.monthForecast')}</TotalLabel>
                      <ForecastTotalValue>{formatCurrency(monthTotals.forecast)}</ForecastTotalValue>
                    </TotalLine>
                    <TotalLine>
                      <TotalLabel>{t('expenses.yearRealized')}</TotalLabel>
                      <YearTotalValue>{formatCurrency(yearTotals.realized)}</YearTotalValue>
                    </TotalLine>
                    <TotalLine $last>
                      <TotalLabel>{t('expenses.yearForecast')}</TotalLabel>
                      <YearTotalValue>{formatCurrency(yearTotals.forecast)}</YearTotalValue>
                    </TotalLine>
                  </TotalRow>
                  {monthTotals.realized > 0 && (
                  <StatsCard>
                    <StatsRow>
                      <StatCard><StatValue color="#27ae60">{formatCurrency(foodTotal)}</StatValue><StatLabel>{t('expenses.food')}</StatLabel></StatCard>
                      <StatCard><StatValue color="#3498db">{formatCurrency(medicalTotal)}</StatValue><StatLabel>{t('expenses.medical')}</StatLabel></StatCard>
                      <StatCard><StatValue color="#e91e63">{formatCurrency(groomingTotal)}</StatValue><StatLabel>{t('expenses.grooming')}</StatLabel></StatCard>
                      <StatCard><StatValue color="#e67e22">{formatCurrency(otherTotal)}</StatValue><StatLabel>{t('expenses.other')}</StatLabel></StatCard>
                    </StatsRow>
                  </StatsCard>
                  )}
                </>
              )}

              <FilterTabs
                tabs={FILTER_TAB_KEYS}
                activeValue={activeFilter}
                onSelect={setActiveFilter}
                showScrollHint
                renderLabel={(tab) => t(tab.key)}
              />

              <AddButton onPress={() => navigation.navigate('AddExpense', { addExpense: () => fetchExpenses(selectedMonthIndex, selectedYear) })}>
                <AddButtonText>{t('expenses.addExpense')}</AddButtonText>
              </AddButton>

              {filteredExpenses.length > 0 ? (
                filteredExpenses.map((item) => (
                  <ExpenseCardItem
                    key={item.id}
                    item={item}
                    onDelete={() => handleConfirmDelete(item, selectedMonthIndex, selectedYear)}
                    onPress={() => openExpense(item)}
                    formatCurrency={formatCurrency}
                    t={t}
                  />
                ))
              ) : (
                <EmptyContainer>
                  <EmptyText>{t('expenses.noExpenses')}</EmptyText>
                  <EmptySubtext>{t('expenses.noExpensesSub')}</EmptySubtext>
                </EmptyContainer>
              )}
            </>
          )}

          {!selectedDog && dogProfiles.length === 0 && (
            <EmptyContainer>
              <EmptyImage source={expensesRecordsImage} resizeMode="contain" />
              <EmptyText>{t('expenses.noPets')}</EmptyText>
              <EmptySubtext>{t('expenses.noPetsSub')}</EmptySubtext>
            </EmptyContainer>
          )}
        </ContentContainer>
      </ScrollView>
    </Container>
    </HeaderlessInset>
  );
}
