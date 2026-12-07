#!/bin/bash
#
# Runs from the iOS Release build phase added by plugins/withCrashlyticsSymbols.js.
# Uploads dSYMs to Crashlytics and checks that the Hermes source map exists.
# The map is an EAS build artifact (dist-sourcemaps/ios.bundle.map). Crashlytics
# symbolicates native frames from the dSYMs. JavaScript frames stay as bundle
# offsets in the dashboard; metro-symbolicate reads this map.

set -euo pipefail

case "${CONFIGURATION:-}" in
  Release*) ;;
  *)
    echo "Crashlytics symbol upload skipped for configuration ${CONFIGURATION:-unknown}"
    exit 0
    ;;
esac

ROOT="${SRCROOT}/.."
MAP_FILE="${ROOT}/dist-sourcemaps/ios.bundle.map"

if [[ ! -f "${MAP_FILE}" ]]; then
  echo "error: JS source map not found at ${MAP_FILE}" >&2
  exit 1
fi

GSP=""
for candidate in \
  "${ROOT}/GoogleService-Info.plist" \
  "${PROJECT_DIR:-}/GoogleService-Info.plist" \
  "${PROJECT_DIR:-}/${TARGET_NAME:-}/GoogleService-Info.plist" \
  "${BUILT_PRODUCTS_DIR:-}/${PRODUCT_NAME:-}.app/GoogleService-Info.plist"
do
  if [[ -f "${candidate}" ]]; then
    GSP="${candidate}"
    break
  fi
done

if [[ -z "${GSP}" ]]; then
  echo "error: GoogleService-Info.plist not found; cannot upload dSYMs" >&2
  exit 1
fi

UPLOAD=""
for candidate in \
  "${PODS_ROOT}/FirebaseCrashlytics/upload-symbols" \
  "${PODS_ROOT}/FirebaseCrashlytics/run"
do
  if [[ -f "${candidate}" ]]; then
    UPLOAD="${candidate}"
    break
  fi
done

if [[ -z "${UPLOAD}" ]]; then
  echo "error: FirebaseCrashlytics upload-symbols was not found under ${PODS_ROOT:-unset}" >&2
  exit 1
fi

if [[ -z "${DWARF_DSYM_FOLDER_PATH:-}" || ! -d "${DWARF_DSYM_FOLDER_PATH}" ]]; then
  echo "error: dSYM folder not found at ${DWARF_DSYM_FOLDER_PATH:-unset}" >&2
  exit 1
fi

echo "Uploading dSYMs from ${DWARF_DSYM_FOLDER_PATH}"
if [[ "${UPLOAD}" == */run ]]; then
  "${UPLOAD}"
else
  "${UPLOAD}" -gsp "${GSP}" -p ios "${DWARF_DSYM_FOLDER_PATH}"
fi

echo "JS source map ready at ${MAP_FILE}"
