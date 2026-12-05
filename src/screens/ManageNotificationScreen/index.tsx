import React, { useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Container, OptionRow, OptionText } from './styles';
import { LanguageContext } from '../../context/LanguageContext';
import {
  hasNotificationPermission,
  requestNotificationAccess,
} from '../../utils/notificationHelper';
import { disableReminders, enableReminders } from '../../utils/rescheduleReminders';

export default function ManageNotificationsScreen() {
  const { t } = useContext(LanguageContext);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingEnable = useRef(false);
  const promptedSettings = useRef(false);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const turnOn = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    pendingEnable.current = false;
    setNotificationsEnabled(true);
    try {
      const { scheduledFailures } = await enableReminders();
      if (scheduledFailures > 0) {
        Alert.alert(tRef.current('common.error'), tRef.current('notifications.rescheduleFailed'));
      }
    } catch (error) {
      console.warn('Could not reschedule reminders', error);
      Alert.alert(tRef.current('common.error'), tRef.current('notifications.rescheduleFailed'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    pendingEnable.current = false;
    setNotificationsEnabled(false);
    try {
      await disableReminders();
      Alert.alert(tRef.current('notifications.disabledTitle'), tRef.current('notifications.disabledMsg'));
    } catch (error) {
      console.warn('Could not disable reminders', error);
      Alert.alert(tRef.current('common.error'), tRef.current('notifications.updateFailed'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const promptOpenSettings = (armPending: boolean) => {
    if (armPending) pendingEnable.current = true;
    Alert.alert(
      tRef.current('notifications.permissionRequired'),
      tRef.current('notifications.enableInSettings'),
      [
        {
          text: tRef.current('common.cancel'),
          style: 'cancel',
          onPress: () => {
            if (armPending) pendingEnable.current = false;
          },
        },
        {
          text: tRef.current('notifications.openSettings'),
          onPress: () => {
            Linking.openSettings().catch(() => {
              Alert.alert(
                tRef.current('common.error'),
                tRef.current('notifications.enableInSettings'),
              );
            });
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          if (armPending) pendingEnable.current = false;
        },
      },
    );
  };

  useEffect(() => {
    let cancelled = false;

    const loadSettings = async () => {
      let enabled = true;
      try {
        const savedSettings = await AsyncStorage.getItem('notificationsEnabled');
        if (savedSettings !== null) enabled = JSON.parse(savedSettings) === true;
      } catch {
        enabled = true;
      }
      if (cancelled) return;
      setNotificationsEnabled(enabled);
      if (!enabled || promptedSettings.current) return;
      promptedSettings.current = true;

      try {
        const granted = await requestNotificationAccess();
        if (cancelled || granted) return;
        promptOpenSettings(false);
      } catch (error) {
        console.warn('Could not read notification permission', error);
      }
    };

    loadSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const completePendingEnable = async () => {
      if (!pendingEnable.current || busyRef.current) return;
      try {
        const granted = await hasNotificationPermission();
        if (!pendingEnable.current || !granted) return;
        await turnOn();
      } catch (error) {
        console.warn('Could not finish enabling notifications', error);
      }
    };

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void completePendingEnable();
    });
    return () => subscription.remove();
  }, []);

  const toggleNotifications = async (next: boolean) => {
    if (busyRef.current) return;

    if (!next) {
      Alert.alert(
        t('notifications.disabledTitle'),
        t('notifications.disableConfirmMsg'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.confirm'),
            style: 'destructive',
            onPress: () => {
              void turnOff();
            },
          },
        ],
      );
      return;
    }

    try {
      const granted = await requestNotificationAccess();
      if (!granted) {
        promptOpenSettings(true);
        return;
      }
    } catch (error) {
      console.warn('Could not request notification permission', error);
      Alert.alert(t('common.error'), t('notifications.enableInSettings'));
      return;
    }

    await turnOn();
  };

  return (
    <Container>
      <OptionRow>
        <OptionText>{t('notifications.enable')}</OptionText>
        <Switch
          value={notificationsEnabled}
          onValueChange={(value) => {
            void toggleNotifications(value);
          }}
          disabled={busy}
        />
      </OptionRow>
    </Container>
  );
}
