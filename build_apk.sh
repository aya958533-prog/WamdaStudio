#!/usr/bin/env bash
set -euo pipefail

ROOT="/home/antigravity/wamda-studio"
ANDROID_DIR="$ROOT/android"
DIST_DIR="$ROOT/dist"
BUILD_DIR="$ROOT/build"

SDK="/opt/android-sdk"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
PLATFORM_JAR="$SDK/platforms/android-35/android.jar"

AAPT2="$BUILD_TOOLS/aapt2"
AAPT="$BUILD_TOOLS/aapt"
D8="$BUILD_TOOLS/d8"
ZIPALIGN="$BUILD_TOOLS/zipalign"
APKSIGNER="$BUILD_TOOLS/apksigner"

KEYSTORE="$ROOT/wamda-release.keystore"
KEY_ALIAS="wamda"
KEY_PASS="wamda2026"

echo "=== 1. Syncing studio web assets ==="
rm -rf "$ANDROID_DIR/assets/www"
mkdir -p "$ANDROID_DIR/assets/www" "$BUILD_DIR" "$DIST_DIR"
cp -r "$ROOT/www/"* "$ANDROID_DIR/assets/www/"

echo "=== 2. Cleaning build directory ==="
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/compiled_res" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex"

echo "=== 3. Compiling Android resources (aapt2) ==="
"$AAPT2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/compiled_res/res.zip"

echo "=== 4. Linking APK & generating R.java ==="
"$AAPT2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  --java "$BUILD_DIR/gen" \
  -A "$ANDROID_DIR/assets" \
  -o "$BUILD_DIR/unsigned.apk" \
  --auto-add-overlay \
  "$BUILD_DIR/compiled_res/res.zip"

echo "=== 5. Compiling Java sources (javac) ==="
find "$ANDROID_DIR/src" "$BUILD_DIR/gen" -name "*.java" > "$BUILD_DIR/sources.txt"
javac \
  --release 11 \
  -cp "$PLATFORM_JAR" \
  -d "$BUILD_DIR/classes" \
  @"$BUILD_DIR/sources.txt"

echo "=== 6. Dexing classes (d8) ==="
find "$BUILD_DIR/classes" -name "*.class" > "$BUILD_DIR/classes.txt"
"$D8" \
  --lib "$PLATFORM_JAR" \
  --min-api 24 \
  --output "$BUILD_DIR/dex" \
  $(cat "$BUILD_DIR/classes.txt")

echo "=== 7. Packaging classes.dex into APK ==="
python3 -c "
import zipfile, shutil
shutil.copy('$BUILD_DIR/unsigned.apk', '$BUILD_DIR/with_dex.apk')
with zipfile.ZipFile('$BUILD_DIR/with_dex.apk', 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write('$BUILD_DIR/dex/classes.dex', 'classes.dex')
"

echo "=== 8. Aligning APK (zipalign) ==="
"$ZIPALIGN" -f -p 4 "$BUILD_DIR/with_dex.apk" "$BUILD_DIR/aligned.apk"

echo "=== 9. Signing APK (apksigner) ==="
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -v \
    -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$KEY_PASS" \
    -keypass "$KEY_PASS" \
    -dname "CN=Wamda Studio, OU=Mobile, O=Wamda AI, C=EG"
fi

FINAL_APK="$DIST_DIR/WamdaStudio.apk"
"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$FINAL_APK" \
  "$BUILD_DIR/aligned.apk"

echo "=== 10. Verifying APK ==="
"$APKSIGNER" verify --verbose "$FINAL_APK"
echo "=== APK Badging ==="
"$AAPT" dump badging "$FINAL_APK" | head -n 15
ls -lh "$FINAL_APK"
echo "=== BUILD SUCCESS: $FINAL_APK ==="
