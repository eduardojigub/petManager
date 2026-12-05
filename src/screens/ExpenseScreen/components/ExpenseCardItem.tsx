import React from 'react';
import { Swipeable } from 'react-native-gesture-handler';
import { ArrowsClockwise, TrashSimple } from 'phosphor-react-native';
import {
  ExpenseCard,
  ExpenseIconContainer,
  ExpenseContent,
  ExpenseTitle,
  ExpenseSubtitle,
  ExpenseRight,
  ExpenseAmount,
  ExpenseDate,
  SwipeDeleteButton,
  RecurringBadge,
  RecurringBadgeText,
  ForecastBadge,
  ForecastBadgeText,
} from '../styles';
import { getExpenseIcon } from '../../../utils/iconMappings';
import { formatShortDate } from '../../../utils/dateFormarter';
import { EXPENSE_TYPE_COLOR, EXPENSE_TYPE_BG, EXPENSE_BORDER_COLOR } from '../../../constants/colors';
import { ExpenseListItem, RecurringFrequency } from '../../../utils/recurringExpenses';

interface ExpenseCardItemProps {
  item: ExpenseListItem;
  onDelete: () => void;
  onPress: () => void;
  formatCurrency: (value: number) => string;
  t: (key: string) => string;
}

function frequencyLabel(frequency: RecurringFrequency | null, t: (key: string) => string): string {
  if (frequency === 'weekly') return t('expenses.weekly');
  if (frequency === 'yearly') return t('expenses.yearly');
  if (frequency === 'monthly') return t('expenses.monthly');
  return t('add.recurring');
}

export default function ExpenseCardItem({ item, onDelete, onPress, formatCurrency, t }: ExpenseCardItemProps) {
  const showSeries = Boolean(item.displayFrequency || item.recurringSourceId || item.projected || item.recurring);
  return (
    <Swipeable
      renderRightActions={() => (
        <SwipeDeleteButton onPress={onDelete}>
          <TrashSimple size={22} color="#fff" />
        </SwipeDeleteButton>
      )}
      overshootRight={false}
    >
      <ExpenseCard
        borderColor={EXPENSE_BORDER_COLOR[item.type] || '#41245c'}
        $forecast={item.isForecast}
        onPress={onPress}
      >
        <ExpenseIconContainer bgColor={EXPENSE_TYPE_BG[item.type] || '#f0eff4'}>
          {getExpenseIcon(item.type, 20, EXPENSE_TYPE_COLOR[item.type] || '#41245c')}
        </ExpenseIconContainer>
        <ExpenseContent>
          <ExpenseTitle>{item.title}</ExpenseTitle>
          <ExpenseSubtitle>{item.type}</ExpenseSubtitle>
          {showSeries && (
            <RecurringBadge>
              <ArrowsClockwise size={10} color="#41245c" />
              <RecurringBadgeText>{frequencyLabel(item.displayFrequency, t)}</RecurringBadgeText>
            </RecurringBadge>
          )}
          {item.isForecast && (
            <ForecastBadge>
              <ForecastBadgeText>{t('expenses.forecast')}</ForecastBadgeText>
            </ForecastBadge>
          )}
        </ExpenseContent>
        <ExpenseRight>
          <ExpenseAmount $forecast={item.isForecast}>{formatCurrency(item.amount)}</ExpenseAmount>
          <ExpenseDate>{formatShortDate(item.date)}</ExpenseDate>
        </ExpenseRight>
      </ExpenseCard>
    </Swipeable>
  );
}
