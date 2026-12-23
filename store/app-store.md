# App Store metinleri ve inceleme notu

App Store Connect → **Uygulamalar → Çizbil**. Ana dil **Türkçe**; **English (U.S.)** ikinci dil olarak eklenir. Parantez
içindeki sayılar Apple'ın karakter sınırıdır; `client/src/lib/storeListing.test.ts` bunları denetler. Ödeme, telefon
numarası ve formların onayı 👤 kullanıcıdadır.

Hazır olanlar: Apple Developer üyeliği, `com.cizbil.app` kimliği (Associated Domains açık), App Store Connect kaydı (sürüm
1.0) ve App Store Connect API anahtarı (GitHub secret'larında). İlk derleme yüklemesi: en alttaki TestFlight bölümü.

---

## Türkçe

**Ad** (30): `Çizbil: Çiz ve Tahmin Et`

**Alt başlık** (30): `Arkadaşlarla çizim oyunu`

**Anahtar kelimeler** (100): `kelime,parti,resim,eğlence,çok oyunculu,online,sahtekar,kırık telefon,aile,grup,takım,kalem,sohbet`

**Tanıtım metni** (170):

```
Oda kur, linki arkadaşlarına gönder, saniyeler içinde başlayın. Yanında kimse yoksa Çizbot ile tek başına dene. Hesap gerekmez.
```

**Açıklama** (4000):

```
Çizbil, arkadaşlarınla aynı anda oynayabileceğin eğlenceli bir çiz-tahmin et oyunu.

Oda kur, linki ya da QR kodu arkadaşlarına gönder, saniyeler içinde oyuna başlayın. Sırası gelen gizli kelimeyi çizer, diğerleri en hızlı tahmin etmeye çalışır. Ne kadar hızlı bilirsen o kadar çok puan!

4 OYUN MODU
• Klasik – Sırayla biri çizer, diğerleri tahmin eder.
• Çizim Yarışı – İki takım aynı kelimeyi aynı anda çizer; ilk bilen takım turu alır.
• Sahtekâr – Biri kelimeyi bilmiyor! Sırayla birer çizgi çizin, sonra sahtekârı oylayın.
• Kırık Telefon – Herkes aynı anda yazar, çizer, tahmin eder; sonunda komik zincirler ortaya çıkar.

ÖZELLİKLER
• 2 ila 12 oyuncu, aynı odada
• Link ya da QR kod ile tek dokunuşla katılma
• Tek başına deneme: Çizbot çizer sen bilirsin, sen çizersin o tahmin eder
• 14 kelime kategorisi, Türkçe ve İngilizce kelimeler
• Kendi kelimelerini ekle: arkadaş grubunuza özel şakalar, diziler, takımlar
• Oyun sonu galerisi: o oyunun tüm çizimleri, istediğini kaydet ya da paylaş
• Renkler, fırça boyutları, şekiller, dolgu ve geri al

GİZLİLİĞİNE SAYGI
• Hesap açmak, e-posta ya da telefon numarası vermek yok
• Takma adın, sohbetin ve çizimlerin oyun sürerken tutulur; oda kapanınca silinir (bildirilen oyuncunun son mesajları inceleme için sınırlı süre saklanır)
• Küfür filtresi; oyuncuları engelleme, bildirme ve oda sahibinin oyuncu çıkarması

Arkadaş toplantıları, aile akşamları, okul arası ya da görüntülü görüşme sırasında oynamak için birebir. Kalemini al, çiz, bil!
```

**Destek URL:** `https://cizbil.com/destek` · **Pazarlama URL:** `https://cizbil.com`
**Gizlilik politikası:** `https://cizbil.com/gizlilik.html`

---

## English (U.S.)

**Name** (30): `Çizbil: Draw & Guess`

**Subtitle** (30): `Party drawing with friends`

**Keywords** (100): `sketch,word,doodle,multiplayer,online,impostor,telephone,pictures,family,group,room,chat,team,pencil`

**Promotional text** (170):

```
Create a room, send the link to your friends and start in seconds. Nobody around? Try it solo with our drawing bot. No account needed.
```

**Description** (4000):

```
Çizbil is a fun draw-and-guess party game you play together with your friends.

Create a room, send the link or QR code to your friends and start playing in seconds. One player draws the secret word, everyone else races to guess it. The faster you guess, the more points you get!

4 GAME MODES
• Classic – One player draws, everyone else guesses. Take turns.
• Drawing Race – Two teams draw the same word at the same time; the first team to guess wins the round.
• Impostor – Someone doesn't know the word! Take turns drawing one line, then vote out the impostor.
• Telephone – Everyone writes, draws and guesses at once; hilarious chains are revealed at the end.

FEATURES
• 2 to 12 players in one room
• Join with one tap via link or QR code
• Solo practice: the bot draws and you guess, then you draw and it guesses
• 14 word categories, words in English and Turkish
• Add your own words: inside jokes, shows, teams
• End-of-game gallery: every drawing of the game, save or share your favourites
• Colours, brush sizes, shapes, fill and undo

RESPECTS YOUR PRIVACY
• No account, no email, no phone number
• Your nickname, chat and drawings are kept while the game runs and deleted when the room closes (a reported player's last messages are kept for a limited time for review)
• Profanity filter; block, report, and the host can remove players

Perfect for parties, family nights, school breaks or playing over a video call. Grab your pencil: draw it, guess it!
```

**Support URL:** `https://cizbil.com/support` · **Marketing URL:** `https://cizbil.com`
**Privacy policy:** `https://cizbil.com/privacy.html`

---

## Uygulama inceleme bilgileri (App Review Information)

- **Sign-in required:** işaretleme (hesap yok).
- **Contact information:** 👤 ad, telefon ve e-posta (e-posta için `cizbiloyun@gmail.com`).

**Notes** (4000):

```
Çizbil is a real-time draw-and-guess game. There is no account, no login, no in-app purchase and no advertising. The app follows the device language (English or Turkish); you can switch with the TR / EN buttons at the top of the home screen.

A) TEST WITH ONE DEVICE (about 2 minutes)
1. Open the app and tap "I agree" on the community rules screen.
2. Type any nickname and tap "Try it solo" under the room code field.
3. A practice game with our bot (Çizbot) starts. The bot draws; type your guess in the box at the bottom.
4. On your turn, pick one of the words and draw it. The bot makes a few wrong guesses, then says the word. The bot does not recognise drawings and uses no AI service.
5. After two rounds you see the results and the gallery of drawings. Tap a drawing to save or share it.

B) TEST WITH A SECOND PERSON
1. On the iPhone, type a nickname and tap "Create Room". A 5-letter room code appears at the top.
2. On any computer or second phone, open https://cizbil.com in a browser, type another nickname, enter the code and tap "Join". No installation is needed.
3. On the iPhone, tap "Start Game". Classic mode needs 2 players.

C) USER-GENERATED CONTENT (Guideline 1.2)
- Rules: before the first game every player must accept the terms, which state zero tolerance for objectionable content.
- Filter: chat messages, nicknames and custom words go through a profanity filter.
- Report: tap the "..." button next to a player, then "Report", and choose a reason. Reports are reviewed within 24 hours. In solo mode you can try the same button on the bot; those test reports are not stored.
- Block: same menu, "Block". The blocked player's messages and drawings disappear immediately. The list is under "Blocked players" on the home screen.
- Remove: the host can remove a player from the room; that player cannot rejoin.
- Rooms are private and can only be joined with a code or link. There is no public lobby and no matching with strangers.
- Contact: cizbiloyun@gmail.com, also at https://cizbil.com/support

D) DATA
No account data exists. "Delete my data on this device" on the home screen removes the nickname, avatar and session stored on the device. The app asks for photo access only if you choose to save a drawing.
```

---

## Formlar 👤 (cevaplar hazır)

| Alan                   | Cevap                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kategori               | Oyunlar → **Kelime**, ikinci alt kategori **Gündelik**                                                                                                                     |
| Yaş derecelendirmesi   | Kullanıcı içeriği (sohbet, çizim): **Var**. Mesajlaşma: **Var**. Şiddet, cinsellik, kumar, uyuşturucu, reklam, kısıtsız web erişimi: **Yok**. Yaşı Apple'ın formu hesaplar |
| Çocuk kategorisi       | **Hayır** (Made for Kids seçilmez)                                                                                                                                         |
| Şifreleme              | Sadece standart HTTPS; `Info.plist` içinde beyan edildi, ayrıca sorulmaz                                                                                                   |
| İçerik hakları         | Üçüncü taraf içeriği **yok**                                                                                                                                               |
| Telif hakkı            | `2026 İbrahim Yegen`                                                                                                                                                       |
| AB tacir (DSA) beyanı  | 👤 Kendi durumuna göre sen seçersin; emin değilsen bir uzmana sor                                                                                                          |
| Ekran görüntüleri 6.9" | `assets/screenshots-iphone/` (1320×2868); küçük iPhone'lar için Apple bunları küçültür                                                                                     |

### Uygulama gizliliği (App Privacy)

"Veri topluyor musunuz?" → **Evet**. İzleme (tracking): **Hayır**. İkisinin de amacı **Uygulama işlevselliği**; dikkatli
olmak için "kullanıcıya bağlı: Evet" seç.

| Veri türü (Apple'daki adı)                                      | Neden                                                                                  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Tanımlayıcılar → **Kullanıcı kimliği**                          | Takma ad ve rastgele oturum kimliği                                                    |
| Kullanıcı içeriği → **Diğer kullanıcı içeriği** (sohbet, çizim) | Oyunun kendisi; bir oyuncu bildirilirse son mesajları inceleme için kısa süre saklanır |

Diğer her şey (gerçek ad, e-posta, telefon, konum, kişiler, fotoğraflar, satın alma, reklam verisi): **Toplanmıyor**.
Reklam ya da ölçüm aracı eklenirse bu bölüm ve gizlilik sayfaları önce güncellenir.

---

## TestFlight: iPhone'da deneme

Derleme, imza ve yükleme GitHub'ın Mac sunucusunda yapılır ([testflight.yml](../.github/workflows/testflight.yml)); Mac ya da
kayıtlı cihaz gerekmez. Uygulama canlı sunucuya bağlanır: istemci yeni bir sunucu özelliği kullanıyorsa önce o canlıya çıkmalı.

1. 👤 GitHub → **Actions → TestFlight → Run workflow** (dal: `main`).
2. Yeşil bitince Apple derlemeyi işler (genelde 5-30 dk). App Store Connect → **Çizbil → TestFlight**'ta görünür.
3. 👤 İlk seferde: **TestFlight → Internal Testing → +** ile bir grup aç, kendi Apple hesabını ekle.
4. 👤 iPhone'a **TestFlight** uygulamasını kur, davet e-postasındaki linki aç, Çizbil'i yükle.
5. Dene: oda kurma, çizim, davet linkinin uygulamayı açması, resmi kaydetme/paylaşma, titreşim, bot ile deneme.

Derleme numarası kendiliğinden artar. Mağazada yeni sürüm açarken (ör. 1.0 → 1.1) `client/ios/App/App.xcodeproj` içindeki
`MARKETING_VERSION` App Store Connect'teki sürümle aynı yapılır.
