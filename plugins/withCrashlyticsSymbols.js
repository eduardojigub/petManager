const { withDangerousMod, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SOURCE_MAP_PATH = 'dist-sourcemaps/ios.bundle.map';
const PHASE_NAME = 'Upload Crashlytics symbols';

const SOURCE_MAP_ENV = `
# Hermes source map for Crashlytics. scripts/upload-crashlytics-symbols.sh reads this path.
if [ -n "$SRCROOT" ]; then
  mkdir -p "\${SRCROOT}/../dist-sourcemaps"
  export SOURCEMAP_FILE="\${SRCROOT}/../${SOURCE_MAP_PATH}"
fi
`;

/**
 * The Crashlytics config plugin in 23.8.8 wires the Android Gradle plugin only.
 * iOS dSYM upload is not a build phase in that version, and the bundle script
 * writes a JS source map only when SOURCEMAP_FILE is set. This plugin does both
 * on the generated iOS project, which EAS rebuilds from app.json.
 */
function withCrashlyticsSourceMapEnv(config) {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, '.xcode.env');
      let contents = fs.existsSync(file)
        ? fs.readFileSync(file, 'utf8')
        : 'export NODE_BINARY=$(command -v node)\n';
      if (!contents.includes(SOURCE_MAP_PATH)) {
        if (!contents.endsWith('\n')) contents += '\n';
        contents += SOURCE_MAP_ENV;
        fs.writeFileSync(file, contents);
      }
      return config;
    },
  ]);
}

function withCrashlyticsUploadPhase(config) {
  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const configurations = project.pbxXCBuildConfigurationSection();
    for (const key of Object.keys(configurations)) {
      const entry = configurations[key];
      if (!entry || typeof entry !== 'object' || !entry.buildSettings) continue;
      if (String(entry.name).replace(/"/g, '') !== 'Release') continue;
      entry.buildSettings.DEBUG_INFORMATION_FORMAT = '"dwarf-with-dsym"';
    }

    const phases = project.hash.project.objects.PBXShellScriptBuildPhase || {};
    const already = Object.keys(phases).some((key) => {
      if (key.endsWith('_comment')) return false;
      const phase = phases[key];
      if (!phase || typeof phase !== 'object') return false;
      const name = String(phase.name || '');
      const script = String(phase.shellScript || '');
      return name.includes(PHASE_NAME) || script.includes('upload-crashlytics-symbols.sh');
    });
    if (already) return config;

    project.addBuildPhase(
      [],
      'PBXShellScriptBuildPhase',
      PHASE_NAME,
      project.getFirstTarget().uuid,
      {
        shellPath: '/bin/sh',
        shellScript: '/bin/bash "${SRCROOT}/../scripts/upload-crashlytics-symbols.sh"\n',
        alwaysOutOfDate: true,
      },
    );
    return config;
  });
}

module.exports = function withCrashlyticsSymbols(config) {
  return withCrashlyticsUploadPhase(withCrashlyticsSourceMapEnv(config));
};
