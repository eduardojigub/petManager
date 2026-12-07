/**
 * Bakes the EAS build profile into the manifest so Crashlytics can tell
 * production, staging (preview), and a local build apart.
 * EAS sets EAS_BUILD_PROFILE while evaluating this file. It is not a secret.
 */
module.exports = ({ config }) => {
  const buildProfile = process.env.EAS_BUILD_PROFILE || 'development';
  return {
    ...config,
    extra: {
      ...(config.extra ?? {}),
      buildProfile,
    },
  };
};
