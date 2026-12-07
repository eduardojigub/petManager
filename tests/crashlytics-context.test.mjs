import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  crashlyticsAttributes,
  environmentForBuildProfile,
} from '../src/firebase/crashlyticsContext.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('production and preview profiles stay distinct', () => {
  assert.equal(environmentForBuildProfile('production'), 'production');
  assert.equal(environmentForBuildProfile('preview'), 'staging');
  assert.equal(environmentForBuildProfile('staging'), 'staging');
  assert.equal(environmentForBuildProfile(undefined), 'development');
  assert.equal(environmentForBuildProfile(''), 'development');
});

test('report keys are the build identity and nothing else', () => {
  const attributes = crashlyticsAttributes({
    buildProfile: 'production',
    appVersion: '2.0.6',
    buildNumber: '205',
  });
  assert.deepEqual(Object.keys(attributes).sort(), [
    'app_version',
    'build_number',
    'build_profile',
    'environment',
  ]);
  assert.equal(attributes.environment, 'production');
  assert.equal(attributes.build_profile, 'production');
  assert.equal(attributes.app_version, '2.0.6');
  assert.equal(attributes.build_number, '205');
  assert.equal(JSON.stringify(attributes).includes('@'), false);
});

test('a blank profile is development and blank versions are unknown', () => {
  assert.deepEqual(
    crashlyticsAttributes({ buildProfile: '  ', appVersion: '', buildNumber: undefined }),
    {
      environment: 'development',
      build_profile: 'development',
      app_version: 'unknown',
      build_number: 'unknown',
    },
  );
});

test('the app forwards only the Firebase uid', () => {
  const reporting = fs.readFileSync(path.join(root, 'src/firebase/crashReporting.ts'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'App.tsx'), 'utf8');
  assert.match(reporting, /setUserId\(getCrashlytics\(\), userId\)/);
  assert.match(app, /syncCrashlyticsUser\(user\?\.uid \?\? null\)/);
  assert.doesNotMatch(reporting, /displayName|photoURL|dogName|petName/);
  assert.doesNotMatch(app, /syncCrashlyticsUser\([^)]*email/);
});

function runUpload(env) {
  return spawnSync('bash', [path.join(root, 'scripts/upload-crashlytics-symbols.sh')], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

test('symbol upload skips a debug build', () => {
  const result = runUpload({ CONFIGURATION: 'Debug' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /skipped/);
});

test('a release build fails closed when the JS source map is missing', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crashlytics-'));
  const ios = path.join(directory, 'ios');
  fs.mkdirSync(ios);
  const result = runUpload({
    CONFIGURATION: 'Release',
    SRCROOT: ios,
    PODS_ROOT: path.join(ios, 'Pods'),
    DWARF_DSYM_FOLDER_PATH: path.join(ios, 'dSYMs'),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /source map/);
});

test('a release build uploads dSYMs with the GoogleService plist', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crashlytics-'));
  const ios = path.join(directory, 'ios');
  const pods = path.join(ios, 'Pods', 'FirebaseCrashlytics');
  const dsyms = path.join(ios, 'dSYMs');
  fs.mkdirSync(pods, { recursive: true });
  fs.mkdirSync(dsyms);
  fs.mkdirSync(path.join(directory, 'dist-sourcemaps'));
  fs.writeFileSync(path.join(directory, 'dist-sourcemaps', 'ios.bundle.map'), '{"version":3}\n');
  fs.writeFileSync(path.join(directory, 'GoogleService-Info.plist'), '<plist></plist>\n');
  const log = path.join(directory, 'upload-log');
  fs.writeFileSync(
    path.join(pods, 'upload-symbols'),
    `#!/bin/bash\nprintf '%s\\n' "$@" > '${log}'\n`,
  );
  fs.chmodSync(path.join(pods, 'upload-symbols'), 0o755);

  const result = runUpload({
    CONFIGURATION: 'Release',
    SRCROOT: ios,
    PODS_ROOT: path.join(ios, 'Pods'),
    DWARF_DSYM_FOLDER_PATH: dsyms,
    PROJECT_DIR: ios,
    TARGET_NAME: 'App',
    BUILT_PRODUCTS_DIR: ios,
    PRODUCT_NAME: 'App',
  });
  assert.equal(result.status, 0, result.stderr);
  const args = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  assert.equal(args[0], '-gsp');
  assert.equal(path.resolve(args[1]), path.join(directory, 'GoogleService-Info.plist'));
  assert.deepEqual(args.slice(2, 4), ['-p', 'ios']);
  assert.equal(path.resolve(args[4]), dsyms);
});
