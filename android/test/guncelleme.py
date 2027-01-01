"""Uygulamanın kendini güncellemesini dener."""
import hashlib, json, os, re, shutil, time
from ortak import *

def yayinla(no):
    os.makedirs('TabakaKesim/wwwroot/indir', exist_ok=True)
    shutil.copy(f'deneme{no}.apk', 'TabakaKesim/wwwroot/indir/Kesimci.apk')
    ozet = hashlib.sha256(open(f'deneme{no}.apk', 'rb').read()).hexdigest()
    json.dump({'surum': no, 'sha256': ozet}, open('TabakaKesim/wwwroot/indir/surum.json', 'w'))

def surum():
    return int(re.search(r'versionCode=(\d+)', adb('shell', 'dumpsys', 'package', PAKET).decode())[1])

def bildirimde(s):
    return s in adb('shell', 'dumpsys', 'notification', '--noredact').decode(errors='replace')

def isi_calistir():
    print(adb('shell', 'cmd', 'jobscheduler', 'run', '-f', PAKET, '1').decode())

def kapat():
    """Ana ekrana döner, arka plandaki uygulamayı Android'in yaptığı gibi bellekten atar."""
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
    def kapandi():
        adb('shell', 'am', 'kill', PAKET)  # yeni arka plana geçmişse Android bunu yok sayabiliyor
        time.sleep(1)
        return not adb('shell', 'pidof', PAKET).strip()
    bekle(kapandi, 'uygulama kapanmadı', 60)

def biri(*s):
    var = {t for t, _, _ in dugumler()}  # birebir: "Settings" cümle içinde de geçiyor
    return next((x for x in s if x in var), None)

def dokun_biri(*s):
    dokun(bekle(lambda: biri(*s), f'{s} görünmedi'))

def bildirime_dokun(ad):
    adb('shell', 'cmd', 'statusbar', 'expand-notifications')
    time.sleep(2)
    ekran(ad)
    dokun('yeni sürümü hazır')

site_ac()
assert surum() == 1

# İlk güncelleme: kurma izni yok, bildirim gelir; dokununca Android izni sorar ve kurar
yayinla(2)
kapat()
isi_calistir()
bekle(lambda: bildirimde('yeni sürümü hazır'), 'yeni sürüm bildirimi gelmedi')
bildirime_dokun('1-bildirim')
KUR, AYAR, GUNCELLE = ('Şimdi kur', 'ŞİMDİ KUR', 'ŞIMDI KUR'), ('Settings', 'SETTINGS'), ('Update', 'UPDATE')
if bekle(lambda: biri(*KUR, *AYAR), 'kurulum başlamadı') in KUR: dokun_biri(*KUR)
bekle(lambda: biri(*AYAR), 'Android izin sormadı')
ekran('2-izin')
dokun_biri(*AYAR)
for _ in range(4):  # yavaş emülatör ilk dokunuşu kaçırabiliyor
    dokun('Allow from this source')
    time.sleep(4)
    if biri(*GUNCELLE): break
bekle(lambda: biri(*GUNCELLE), 'onay ekranı çıkmadı')  # izin açılınca Android kendisi getirir
ekran('3-onay')
dokun_biri(*GUNCELLE)
bekle(lambda: surum() == 2, 'izin verilince güncellenmedi', 60)
bekle(lambda: bildirimde('Kesimci güncellendi'), 'güncellendi bildirimi gelmedi')
print('tamam: ilk güncelleme')

# Sonraki güncelleme, uygulama kapalıyken: hiç dokunmadan kurulur
site_ac()
kapat()
yayinla(3)
isi_calistir()
bekle(lambda: surum() == 3, 'kapalıyken güncellenmedi', 60)
bekle(lambda: bildirimde('Kesimci güncellendi'), 'güncellendi bildirimi gelmedi')
print('tamam: kapalıyken güncelleme')

# Açıkken: sormadan kapatmaz; bildirime dokununca sorar ve kurar
time.sleep(31)  # Android art arda sessiz kurulumlar arasında 30 saniye ister
site_ac()
yayinla(4)
isi_calistir()
bekle(lambda: bildirimde('yeni sürümü hazır'), 'yeni sürüm bildirimi gelmedi')
assert surum() == 3, 'açık uygulama sorulmadan güncellendi'
bildirime_dokun('4-acikken-bildirim')
bekle(lambda: biri(*KUR), 'güncelleme sorusu çıkmadı')
ekran('5-guncelleme-sorusu')
dokun_biri(*KUR)
bekle(lambda: surum() == 4, 'dokununca güncellenmedi', 60)
print('tamam: açıkken güncelleme')

assert not cokme(), cokme()
print('TAMAM')
