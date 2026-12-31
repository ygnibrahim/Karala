#!/bin/bash
# iOS paketi eski iPhone'larda açılır mı: SwiftUICore (iOS 18'de geldi) ve libswiftWebKit eski iOS'ta yoktur. Uygulama ya da
# içindeki bir kütüphane bunlara ZORUNLU bağlanırsa iOS uygulamayı açılışta kapatır. Weak bağlantı sorun değildir.
# Kullanım (Mac'te): bash check-ios-links.sh yol/App.app
set -euo pipefail

APP="${1:?Kullanım: check-ios-links.sh yol/App.app}"
MAIN="$APP/$(basename "$APP" .app)"
[ -f "$MAIN" ] || { echo "::error::Uygulama dosyası yok: $MAIN"; exit 1; }

bad=0
while IFS= read -r -d '' file; do
  # Yalnızca çalıştırılabilir kod; resim, web dosyası vb. atlanır.
  case "$(file -b "$file")" in *Mach-O*) ;; *) continue ;; esac
  links=$(otool -arch all -l "$file" | awk '
    $1 == "cmd" { cmd = $2 }
    $1 == "name" && cmd ~ /^LC_(LOAD|REEXPORT|LOAD_WEAK|LOAD_UPWARD|LAZY_LOAD)_?DYLIB$/ {
      print (cmd == "LC_LOAD_WEAK_DYLIB" ? "weak" : "zorunlu"), $2
    }' | sort -u)
  # Liste boşsa denetim bir şey okuyamamıştır; sessizce geçme.
  [ -n "$links" ] || { echo "::error::Bağlı kütüphaneler okunamadı: $file"; exit 1; }
  found=$(grep -E '/(SwiftUICore|libswiftWebKit\.dylib)$' <<< "$links" || true)
  echo "${file#"$APP"/}: ${found:-SwiftUICore ve libswiftWebKit yok}"
  if grep -q '^zorunlu' <<< "$found"; then
    echo "::error::${file#"$APP"/} eski iOS'ta olmayan bir kütüphaneye zorunlu bağlı; uygulama orada açılmaz."
    bad=1
  fi
done < <(find "$APP" -type f -print0)
exit "$bad"
