# TabakaKesim (Kesimci)

Verilen parça ölçülerini tabakaya en az fireyle yerleştirir ve kesimi adım adım gösterir.

## Kesim mantığı

Yatar daire ve CNC ebatlama sırasını izler. Her kesim levhanın bir ucundan öbür ucuna kadar gider.

1. **En:** Tabaka, parçaların enine göre boydan boya bantlara ayrılır (örneğin 600 mm).
2. **Boy:** Her bant, parçaların boyuna göre enlemesine kesilir.

Testere payı her kesimde düşülür. Bantlar tabakanın uzun kenarı boyunca gider. İki seçenek fireyi azaltabilir:

- **Parçalar döndürülebilir:** Desensiz malzemede en ile boy yer değiştirebilir.
- **Bant artığından dar parça da çıkar:** Bandın ucunda kalan yere daha dar parçalar konur. Bu parçalar için bir kesim daha gerekir. Baştan açık gelir.

## Birim

Ölçüler varsayılan olarak cm girilir ve gösterilir. "Birim" ayarından mm seçilebilir, seçim tarayıcıda hatırlanır. Testere payı her zaman mm'dir.

## Resimden ölçü okuma

"Resimden ölçü oku" ile ölçü listesinin fotoğrafı seçilir. Okuma tarayıcıda yapılır, resim hiçbir yere gönderilmez. Bulunan ölçüler hesaba girmeden önce düzeltilebilir bir listede gösterilir. Net okunamayan satırlar sarı çerçevelidir.

`600x720 2 adet`, `2 adet 600x720`, `60 x 72,5 = 2` gibi satırları ve `En / Boy / Adet` başlıklı tabloları tanır.

El yazısıyla yazılmış `en x boy = adet` satırlarını, yalnızca rakam, nokta, çarpı ve eşittir bilen küçük bir ağ okur (`panel-cut-frontend/public/model/rakam.bin`). Basılı yazıyı ve tabloları Tesseract okur. El yazısında yine de hata olabilir, listeyi resimle karşılaştırın.

Ağı yeniden eğitmek için (`mnist` klasöründe MNIST rakamlarının `mnist.npz` ve `mnistt.npz` dosyaları olmalı, Windows yazı tiplerini kullanır):

```bash
python egitim/egit.py mnist 25
cp mnist/rakam.bin panel-cut-frontend/public/model/
```

Gerçek listelerden etiketli satır kesitleri varsa `GERCEK_SATIRLAR=egitim/gercek.npz` ile eğitime katılır. Bu dosya müşteri yazısı içerdiği için depoya konmaz. Yeni eğitimi var olan ağdan sürdürmek için sona `mnist/net.pt` eklenir.

## Excel'den kesim listesi

"Excel'den ekle" ile Mobilya Tasarım uygulamasının dışa aktardığı kesim listesi (`.csv` veya Excel'de kaydedilmiş `.xlsx`) okunur. Modüllere dağılmış aynı parçalar toplanır. Her malzeme ayrı tabakalardan kesilir. Cam, ayna ve tezgah seçilmeden gelir. "Boy" ve "En" başlıklı başka tablolar da okunabilir.

## Çalıştırma

.NET 9 SDK gerekir.

```bash
cd TabakaKesim
dotnet run --urls http://localhost:5000
```

Arayüzü değiştirince (Node.js gerekir): `bash deploy/arayuzu-derle.sh`

## Test

```bash
dotnet test TabakaKesim.Tests
cd panel-cut-frontend && npm ci && npm test
```

## Sunucuya yükleme

Sunucuda Docker ve Tailscale kurulu olmalı. Site yalnızca Tailscale ağından açılır (kapı 4300).

```bash
HOST=kullanici@sunucu bash deploy/sunucuya-yukle.sh
```

Windows paketini sitedeki `/indir/Kesimci-Windows.zip` adresine koymak için: `HOST=kullanici@sunucu bash deploy/windows-paketi.sh`

## Android uygulaması

Uygulama sunucudaki siteyi açar, telefonda Tailscale açık olmalı. Fotoğraf çekme, galeriden resim ve dosyadan kesim listesi seçme çalışır. Site değişince uygulamayı yeniden kurmak gerekmez.

İmzalayıp sitedeki `/indir/Kesimci.apk` adresine koymak için (`SURUM` her yayında artmalı, imza anahtarı `~/kesimci-imza` içinde durur ve değişmemeli):

```bash
HOST=kullanici@sunucu ADRES=http://sunucu:4300 SURUM=2 bash deploy/android-paketi.sh
```

Yüklü uygulamalar yeni sürümü kendisi bulur (`/indir/surum.json`). Açılışta ve arka planda yaklaşık 15 dakikada bir bakar; telefon uykudaysa Android bunu geciktirebilir. İlk güncellemede bildirime dokunulur ve Android'in "bu kaynaktan yükle" izni bir kez verilir. Sonrakilerde, Android 12 ve üstünde, uygulama kapalıysa kendiliğinden indirip kurar ve "Kesimci güncellendi" bildirimi gösterir. Uygulama açıksa veya Android onay istiyorsa "yeni sürümü hazır" bildirimi gelir, dokununca kurulur. Sürüm 1'de bu özellik yoktur; o telefonlara paket bir kez elle kurulmalı.

`android/` değişince GitHub uygulamayı bir emülatörde dener.
