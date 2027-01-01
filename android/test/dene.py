"""Siteyi, dosya seçmeyi, kamerayı ve bağlantı hatasını dener."""
import subprocess, time
from ortak import *

def liste_sec():
    site_dokun("Excel'den ekle")
    bekle(lambda: onde() != PAKET, 'dosya seçici açılmadı')
    for _ in range(10):  # yavaş emülatörde dosyalar geç listelenebiliyor
        if yazi('liste.csv'): break
        time.sleep(1)
    ekran('2-dosya-secici')
    if not yazi('liste.csv'):
        dokun('Show roots')
        dokun('Downloads')
    for _ in range(4):  # yavaş emülatör ilk dokunuşu kaçırabiliyor
        if onde() == PAKET: break
        dokun('liste.csv')
        time.sleep(2)
    bekle(lambda: sitede('6 parçayı ekle'), 'seçilen liste okunmadı')

for izin in ('CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'RECORD_AUDIO'):
    adb('shell', 'pm', 'grant', 'com.android.camera2', 'android.permission.' + izin)
adb('logcat', '-c')
adb('push', 'android/test/liste.csv', '/sdcard/Download/liste.csv')
site_ac()
ekran('1-acilis')

liste_sec()
ekran('3-liste-okundu')
# Geri tuşu uygulamadan çıkarmaz, pencereyi kapatır
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
bekle(lambda: not sitede('6 parçayı ekle'), 'geri tuşu pencereyi kapatmadı', 10)
assert onde() == PAKET, 'geri tuşu uygulamadan çıkardı'
print('tamam: liste okundu, geri tuşu')

liste_sec()
site_dokun('6 parçayı ekle')
bekle(lambda: sitede('Adım 1 /'), 'kesim planı çıkmadı')
time.sleep(2)
ekran('4-kesim-plani')
print('tamam: kesim planı')

# Kamerayla çek
site_dokun('Parçalar')
site_dokun('Resimden oku')
bekle(lambda: onde() != PAKET, 'resim seçici açılmadı')
time.sleep(2)
ekran('5-resim-secici')
dokun('Camera')
time.sleep(5)
ekran('6-kamera')
for _ in range(3):
    if yazi('NEXT'): dokun('NEXT')
dokun('Shutter')
time.sleep(3)
dokun('Done')
bekle(lambda: js("[...document.querySelectorAll('[role=dialog] img, [role=dialog] canvas')].some(x => (x.naturalWidth || x.width) > 100)"), 'çekilen fotoğraf siteye gelmedi')
ekran('7-fotograf-geldi')
print('tamam: kamera')

# Seçmekten vazgeçince uygulama çalışmaya devam eder, boş fotoğraf kalmaz
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
site_dokun('Resimden oku')
bekle(lambda: onde() != PAKET, 'resim seçici ikinci kez açılmadı')
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
bekle(lambda: onde() == PAKET, 'vazgeçince uygulamaya dönülmedi')
time.sleep(1)
kayitlar = adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_display_name').decode()
assert kayitlar.count('kesimci-') == 1, 'galeride boş kayıt kaldı: ' + kayitlar
print('tamam: vazgeçme')

# Sunucu yokken anlaşılır ekran
subprocess.run(['pkill', '-f', 'TabakaKesim.dll'])
time.sleep(1)
ac()
bekle(lambda: yazi('Sunucuya ulaşılamadı') and yazi('Yeniden dene'), 'bağlantı hatası ekranı çıkmadı')
ekran('8-sunucu-yok')
dokun('Adresi değiştir')
bekle(lambda: yazi('Bağlan'), 'adres ekranı açılmadı')
ekran('9-adres')

assert not cokme(), cokme()
print('TAMAM')
