#!/bin/bash
# GEÇİCİ: eski (main) ve yeni kodu verilen iOS sürümünün simülatöründe açar.
set -uo pipefail
IOS=$1; DEV=$2; ROOT=$PWD
ls -d /Applications/Xcode*; xcodebuild -version
if ! xcrun simctl list runtimes | grep -q "iOS $IOS"; then
  echo "iOS $IOS indiriliyor"; xcodebuild -downloadPlatform iOS -buildVersion "$IOS" > /dev/null 2>&1
fi
xcrun simctl list runtimes
RT=$(xcrun simctl list runtimes | grep "^iOS $IOS" | grep -v unavailable | tail -1 | awk '{print $NF}')
[ -n "$RT" ] || { echo "::error::iOS $IOS simülatörü yok"; exit 1; }

(cd client && npx vite build --mode android >/dev/null && npx cap sync ios | tail -2)
git fetch -q --depth 1 origin main
git archive FETCH_HEAD client/ios/App/App client/ios/App/App.xcodeproj | tar -x -C "$RUNNER_TEMP"
# Deneme paketi: koşullar onaylanmış başlasın ki davet kodu ekranda görünsün.
TV=$(sed -n "s/.*TERMS_VERSION = '\([^']*\)'.*/\1/p" client/src/lib/terms.ts | head -1); echo "koşul sürümü: $TV"
echo "localStorage.setItem('karala.terms', '$TV');" > client/ios/App/App/public/deneme.js
sed -i '' 's#<head>#<head><script src="/deneme.js"></script>#' client/ios/App/App/public/index.html

# Simülatörde davet linki: yetkiler uygulamanın içine gömülür. Takım kimliği canlı sitedeki dosyadan okunur, yazdırılmaz.
APPID=$(curl -sS https://cizbil.com/.well-known/apple-app-site-association | python3 -c 'import json,sys; print(json.load(sys.stdin)["applinks"]["details"][0]["appIDs"][0])')
echo "::add-mask::${APPID%%.*}"
X="$RUNNER_TEMP/x.xcent"; cp client/ios/App/App/App.entitlements "$X"
plutil -insert application-identifier -string "$APPID" "$X"
xcrun derq query -f xml -i "$X" -o "$X.der" --raw || true
build() {
  local flags="-Wl,-sectcreate,__TEXT,__entitlements,$X"
  [ -s "$X.der" ] && flags="$flags -Wl,-sectcreate,__TEXT,__ents_der,$X.der"
  sed -i '' "s#PRODUCT_BUNDLE_IDENTIFIER = com.cizbil.app;#&OTHER_LDFLAGS = \"\$(inherited) $flags\";#" "$1/App/App.xcodeproj/project.pbxproj"
  (cd "$1/App" && xcodebuild -project App.xcodeproj -scheme App -configuration Release -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath build ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build > build.log 2>&1 || grep error: build.log)
  tail -2 "$1/App/build.log"
}
# Eski kod aynı klasörde derlenir (paket yolları aynı kalsın), sonra yenisi geri konur.
P=client/ios/App; cp -R $P/App "$RUNNER_TEMP/yeni-App"; cp -R $P/App.xcodeproj "$RUNNER_TEMP/yeni-proj"
cp "$RUNNER_TEMP"/client/ios/App/App/*.swift $P/App/; cp "$RUNNER_TEMP/client/ios/App/App.xcodeproj/project.pbxproj" $P/App.xcodeproj/
build client/ios
OLD="$RUNNER_TEMP/eski/App.app"; mkdir -p "$RUNNER_TEMP/eski"; cp -R $P/build/Build/Products/Release-iphonesimulator/App.app "$OLD"
rm -rf $P/App $P/App.xcodeproj $P/build; cp -R "$RUNNER_TEMP/yeni-App" $P/App; cp -R "$RUNNER_TEMP/yeni-proj" $P/App.xcodeproj
build client/ios
NEW=$P/build/Build/Products/Release-iphonesimulator/App.app
echo "== denetim: eski"; bash scripts/check-ios-links.sh "$OLD" | sed 's/::error::/HATA: /'; echo "== denetim: yeni"; bash scripts/check-ios-links.sh "$NEW"

if [ "$IOS" = 26 ]; then
  echo "== denetim: gerçek cihaz (iphoneos) derlemesi, yeni"
  (cd client/ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
    -derivedDataPath build-cihaz CODE_SIGNING_ALLOWED=NO build 2>&1 | tail -2)
  bash scripts/check-ios-links.sh client/ios/App/build-cihaz/Build/Products/Release-iphoneos/App.app
fi

U=$(xcrun simctl create deneme "com.apple.CoreSimulator.SimDeviceType.$DEV" "$RT")
xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" > /dev/null
shot() { xcrun simctl io "$U" screenshot "$RUNNER_TEMP/$1.png" >/dev/null 2>&1; sips -Z 700 -s format jpeg -s formatOptions 45 "$RUNNER_TEMP/$1.png" --out "$RUNNER_TEMP/$1.jpg" >/dev/null; echo "SHOT $1 $(base64 -i "$RUNNER_TEMP/$1.jpg" | tr -d '\n')"; }
alive() { xcrun simctl spawn "$U" launchctl list | grep com.cizbil.app | awk '$1 != "-"'; }
result() { sleep "$2"; if [ -n "$(alive)" ]; then echo "SONUC iOS $IOS $1: ÇALIŞIYOR"; else echo "SONUC iOS $IOS $1: KAPANDI"; fi; shot "$1"; }
for v in eski yeni; do
  [ $v = eski ] && app=$OLD || app=$NEW
  xcrun simctl uninstall "$U" com.cizbil.app 2>/dev/null
  xcrun simctl install "$U" "$app" && xcrun simctl launch "$U" com.cizbil.app
  result "$v-acilis" 25
  sleep 5; for c in $(ls -t ~/Library/Logs/DiagnosticReports/App-*.ips 2>/dev/null | head -1); do echo "çökme raporu:"; grep -o 'Library not loaded[^"]*' "$c" | head -2; rm -f "$c"; done
  [ -n "$(alive)" ] || continue
  sleep 45 # iOS'un site eşleşmesini indirmesi için
  xcrun simctl terminate "$U" com.cizbil.app; sleep 2
  xcrun simctl openurl "$U" 'https://cizbil.com/?oda=WXYZK'; result "$v-link-kapaliyken" 20
  xcrun simctl openurl "$U" 'https://cizbil.com/?oda=ABCDE'; result "$v-link-acikken" 12
done
