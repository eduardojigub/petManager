import { useState, useContext } from 'react';
import { Alert } from 'react-native';
import { collection, addDoc, doc, updateDoc } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import { db } from '../../../firebase/Firestore';
import { DogProfileContext } from '../../../context/DogProfileContext';
import { LanguageContext } from '../../../context/LanguageContext';
import { parseTimeString } from '../../../utils/timeFormatting';
import { scheduleReminder, cancelNotification } from '../../../utils/notificationHelper';
import {
  SCHEDULE_REMINDER_OPTIONS,
  buildScheduleReminderContent,
  scheduleTriggerFromDate,
} from '../../../utils/reminderPlan';

export { SCHEDULE_REMINDER_OPTIONS as REMINDER_OPTION_KEYS };

export function useScheduleForm(schedule: any, isEditMode: boolean) {
  const { selectedDog } = useContext(DogProfileContext);
  const { t } = useContext(LanguageContext);

  const parsedDate = schedule?.date
    ? new Date(Date.parse(`${schedule.date}T00:00:00`))
    : new Date();
  const parsedTime = schedule?.time ? parseTimeString(schedule.time) : new Date();

  const [description, setDescription] = useState(schedule?.description || '');
  const [date, setDate] = useState(parsedDate);
  const [time, setTime] = useState(parsedTime);
  const [type, setType] = useState(schedule?.type || '');
  const [reminder, setReminder] = useState(schedule?.pushNotification || false);
  const [reminderMinutes, setReminderMinutes] = useState(schedule?.reminderMinutes ?? 60);

  const handleSave = async (onSuccess: () => void) => {
    if (!type) { Alert.alert(t('common.error'), t('alert.selectType')); return; }
    if (!description.trim()) { Alert.alert(t('common.error'), t('alert.addDescription')); return; }

    const userId = getAuth().currentUser?.uid;
    if (!userId) { Alert.alert(t('common.error'), t('alert.userNotLogged')); return; }

    const selectedDateTime = new Date(date);
    selectedDateTime.setHours(time.getHours(), time.getMinutes(), 0, 0);

    if (selectedDateTime.getTime() <= Date.now()) {
      Alert.alert(t('alert.invalidDateTime'), t('alert.invalidDateTimeMsg'));
      return;
    }

    try {
      // Cancel old notification first using the helper (safe if null/already fired)
      if (isEditMode) {
        await cancelNotification(schedule?.notificationId);
      }

      // Save to Firestore first, then schedule notification to avoid orphaned notifications
      const savedTime = `${String(selectedDateTime.getHours()).padStart(2, '0')}:${String(selectedDateTime.getMinutes()).padStart(2, '0')}`;
      const scheduleData: any = {
        description, date: date.toLocaleDateString('en-CA'), time: savedTime,
        dogId: selectedDog!.id, userId, notificationId: null, type,
        emailReminder: false, pushNotification: reminder,
        reminderMinutes: reminder ? reminderMinutes : null,
      };

      let docRef: any;
      if (isEditMode && schedule) {
        await updateDoc(doc(db, 'schedules', schedule.id), scheduleData);
        docRef = doc(db, 'schedules', schedule.id);
      } else {
        docRef = await addDoc(collection(db, 'schedules'), scheduleData);
      }

      // Schedule notification after Firestore save succeeds (uses helper with correct trigger + global toggle check)
      if (reminder) {
        const notificationId = await scheduleReminder({
          ...buildScheduleReminderContent(t, { type, description, reminderMinutes }),
          triggerDate: scheduleTriggerFromDate(selectedDateTime, reminderMinutes),
        });

        if (notificationId) {
          const docId = isEditMode ? schedule.id : docRef.id;
          await updateDoc(doc(db, 'schedules', docId), { notificationId });
        }
      }

      Alert.alert(t('common.success'), isEditMode ? t('alert.scheduleUpdated') : t('alert.scheduleSaved'));
      onSuccess();
    } catch (error) {
      console.error('Error saving schedule', error);
      Alert.alert(t('common.error'), t('alert.failedSaveSchedule'));
    }
  };

  return {
    description, setDescription, date, setDate, time, setTime,
    type, setType, reminder, setReminder, reminderMinutes, setReminderMinutes,
    handleSave, t,
  };
}
