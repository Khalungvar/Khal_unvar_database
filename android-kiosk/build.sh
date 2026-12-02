#!/usr/bin/env bash
# בונה את ungvar-kiosk.apk (בלי Gradle): aapt2 → javac → d8 → zipalign → apksigner
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"
BT="$SDK/build-tools/$(ls "$SDK/build-tools" | sort -V | tail -1)"
JAR="$SDK/platforms/$(ls "$SDK/platforms" | grep -E '^android-[0-9]+$' | sort -V | tail -1)/android.jar"
VC="${VERSION_CODE:-1}"
rm -rf out && mkdir -p out/classes out/dex out/gen res/mipmap
cp ../img/terminal-192.png res/mipmap/ic_launcher.png
KP="$(head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9)"  # מפתח חתימה חד-פעמי לבנייה הזאת (לא נשמר בשום מקום)
keytool -genkeypair -keystore out/kiosk.jks -storepass "$KP" -keypass "$KP" -alias kiosk -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Ungvar Kiosk" >/dev/null 2>&1
"$BT/aapt2" compile --dir res -o out/res.zip
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -o out/base.apk out/res.zip \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$VC" --version-name "1.$VC" --java out/gen
javac -encoding UTF-8 -source 1.8 -target 1.8 -bootclasspath "$JAR" -classpath "$JAR" -d out/classes $(find src out/gen -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output out/dex $(find out/classes -name '*.class')
cp out/base.apk out/unsigned.apk
(cd out/dex && zip -q -j ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 out/unsigned.apk out/aligned.apk
"$BT/apksigner" sign --ks out/kiosk.jks --ks-pass "pass:$KP" --key-pass "pass:$KP" --out dist/ungvar-kiosk.apk out/aligned.apk
"$BT/apksigner" verify --print-certs dist/ungvar-kiosk.apk | head -3
ls -la dist/ungvar-kiosk.apk
