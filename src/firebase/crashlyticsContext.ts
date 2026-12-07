/**
 * Keys attached to every Crashlytics report.
 * Only build identity: environment, profile, version, and build number.
 * The Firebase uid is set separately, and nothing else about the account or the pet.
 */

export type CrashEnvironment = 'production' | 'staging' | 'development';

export function environmentForBuildProfile(buildProfile: string | undefined): CrashEnvironment {
  if (buildProfile === 'production') return 'production';
  if (buildProfile === 'preview' || buildProfile === 'staging') return 'staging';
  return 'development';
}

export function crashlyticsAttributes(input: {
  buildProfile: string | undefined;
  appVersion: string | undefined;
  buildNumber: string | undefined;
}): Record<string, string> {
  const buildProfile = input.buildProfile?.trim() ? input.buildProfile.trim() : 'development';
  return {
    environment: environmentForBuildProfile(buildProfile),
    build_profile: buildProfile,
    app_version: input.appVersion?.trim() ? input.appVersion.trim() : 'unknown',
    build_number: input.buildNumber?.trim() ? input.buildNumber.trim() : 'unknown',
  };
}
