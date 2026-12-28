#!/usr/bin/env bash
# Gera o APK de depuração (assinado com chave de depuração local) sem Gradle:
# aapt2 (recursos) -> javac -> d8 (dex) -> zip -> zipalign -> apksigner.
# Requisitos: JDK 17+ e Android SDK com build-tools 34 e plataforma 34.
#   ANDROID_HOME (padrão: /tmp/android/sdk) e JAVA_HOME (padrão: /tmp/android/jdk)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_HOME="${ANDROID_HOME:-/tmp/android/sdk}"
JAVA_HOME="${JAVA_HOME:-/tmp/android/jdk}"
export PATH="$JAVA_HOME/bin:$PATH"
BUILD_TOOLS="$ANDROID_HOME/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
OUT="$ROOT/build/apk"
DIST="$ROOT/dist"
APK_NAME="caliber-horizon-0.2.0-debug.apk"

for f in "$BUILD_TOOLS/aapt2" "$BUILD_TOOLS/d8" "$BUILD_TOOLS/zipalign" "$BUILD_TOOLS/apksigner" "$ANDROID_JAR" "$JAVA_HOME/bin/javac" "$JAVA_HOME/bin/keytool"; do
  if [ ! -e "$f" ]; then
    echo "Ferramenta ausente: $f" >&2
    exit 1
  fi
done

echo "[1/7] Cliente web"
node "$ROOT/tools/build-web.mjs"

rm -rf "$OUT"
mkdir -p "$OUT/assets/www" "$OUT/gen" "$OUT/classes" "$OUT/dex" "$DIST"
cp -R "$ROOT/build/web/." "$OUT/assets/www/"

echo "[2/7] Recursos Android (aapt2 compile)"
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/android/res" -o "$OUT/res.zip"

echo "[3/7] Manifesto e assets (aapt2 link)"
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/android/AndroidManifest.xml" \
  -A "$OUT/assets" \
  --java "$OUT/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --auto-add-overlay \
  "$OUT/res.zip"

echo "[4/7] Classes Java (javac)"
"$JAVA_HOME/bin/javac" --release 8 -Xlint:-options -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$OUT/gen" "$ROOT/android/java" -name '*.java')

echo "[5/7] DEX (d8)"
"$BUILD_TOOLS/d8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')

echo "[6/7] Empacotar e alinhar"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q -X "$OUT/unsigned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

KS="$ROOT/android/debug.keystore"
if [ ! -f "$KS" ]; then
  echo "[7/7] Criar chave de depuração e assinar"
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KS" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Caliber Horizon Debug,O=Caliber Horizon,C=BR" >/dev/null 2>&1
else
  echo "[7/7] Assinar"
fi
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KS" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey \
  --out "$DIST/$APK_NAME" "$OUT/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --print-certs "$DIST/$APK_NAME" | head -3
echo "APK: $DIST/$APK_NAME ($(du -h "$DIST/$APK_NAME" | cut -f1))"
