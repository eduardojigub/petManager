import Constants from 'expo-constants';
import {
  crash,
  getCrashlytics,
  setAttribute,
  setAttributes,
  setUserId,
} from '@react-native-firebase/crashlytics';
import { crashlyticsAttributes } from './crashlyticsContext';

function readBuildProfile(): string | undefined {
  const extra = Constants.expoConfig?.extra;
  if (!extra || typeof extra !== 'object') return undefined;
  const value = (extra as { buildProfile?: unknown }).buildProfile;
  return typeof value === 'string' ? value : undefined;
}

/** Installs the JS handlers and tags the report with the build, not the person. */
export function configureCrashReporting(): void {
  try {
    const crashlytics = getCrashlytics();
    const attributes = crashlyticsAttributes({
      buildProfile: readBuildProfile(),
      appVersion: Constants.nativeAppVersion ?? Constants.expoConfig?.version,
      buildNumber: Constants.nativeBuildVersion ?? undefined,
    });
    setAttributes(crashlytics, attributes).catch(() => undefined);
  } catch (error) {
    console.warn('Crashlytics setup failed', error);
  }
}

/** Associates the report with the Firebase uid only. Pass null after sign-out. */
export function syncCrashlyticsUser(uid: string | null): void {
  try {
    const userId = uid ?? '';
    setUserId(getCrashlytics(), userId).catch(() => undefined);
  } catch (error) {
    console.warn('Crashlytics user id failed', error);
  }
}

/** Fatal native crash for a release build. Debug builds do not send it. */
export async function triggerTestCrash(): Promise<void> {
  const crashlytics = getCrashlytics();
  await setAttribute(crashlytics, 'test_crash', 'true');
  crash(crashlytics);
}
