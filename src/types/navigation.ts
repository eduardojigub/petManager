import { DogProfile } from './dogProfile';

export interface HealthRecord {
  id: string;
  type: string;
  description: string;
  date: string;
  image?: string | null;
  dogId: string;
  userId?: string;
  extraInfo?: string;
  dueDate?: string | null;
  reminder?: boolean;
  reminderDays?: number | null;
  // Vet Appointment
  vetName?: string | null;
  clinicName?: string | null;
  visitWeight?: string | null;
  // Vaccine
  batchNumber?: string | null;
  // Medication
  dosage?: string | null;
  frequency?: string | null;
  // Pet Groomer
  services?: string | null;
  // Notification
  notificationId?: string | null;
}

export interface Schedule {
  id: string;
  description: string;
  date: string;
  time: string;
  dogId: string;
  userId: string;
  notificationId?: string;
  type: string;
  pushNotification?: boolean;
  reminderMinutes?: number | null;
  isUpcoming?: boolean;
  isPast?: boolean;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  type: string;
  date: string;
  dogId: string;
  userId?: string;
  recurring?: boolean;
  recurringFrequency?: 'weekly' | 'monthly' | 'yearly' | null;
  recurringSourceId?: string;
  occurrenceDate?: string;
  excludedOccurrenceDates?: string[];
  seriesOverride?: boolean;
}

export type ExpenseStackParamList = {
  ExpenseScreen: undefined;
  AddExpense: {
    expense?: Expense & { projected?: boolean };
    seriesScope?: 'occurrence' | 'series';
    addExpense?: (expense: Expense) => void;
  };
};

export type AuthStackParamList = {
  Initial: undefined;
  SignIn: undefined;
  SignUp: undefined;
  ForgotPassword: undefined;
};

export type ProfileStackParamList = {
  Profile: undefined;
  EditProfile: DogProfile | undefined;
};

export type HealthStackParamList = {
  HealthRecords: { onGoBack?: () => void } | undefined;
  HealthRecordDetails: { record: HealthRecord };
  AddHealthRecord: {
    record?: HealthRecord;
    isEditMode?: boolean;
    addRecord?: (record: any) => void;
    onGoBack?: () => void;
    fromProfile?: boolean;
  };
};

export type ScheduleStackParamList = {
  ScheduleScreen: undefined;
  AddSchedule: {
    schedule?: Schedule;
    isEditMode?: boolean;
    fromProfile?: boolean;
  } | undefined;
};

export type SettingsStackParamList = {
  SettingsMain: undefined;
  Account: undefined;
  EditUserProfile: undefined;
  ManageNotifications: undefined;
  AccountSettings: undefined;
  DeleteAccount: undefined;
  Help: undefined;
};

export type AppTabsParamList = {
  ProfileTab: undefined;
  Health: undefined;
  Schedule: undefined;
  Expenses: {
    expense?: Expense;
  } | undefined;
  Settings: undefined;
};
