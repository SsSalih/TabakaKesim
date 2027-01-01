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

site_ac()

# Kapalıyken: kendiliğinden kurar ve bildirir
assert surum() == 1
yayinla(2)
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
time.sleep(3)
adb('shell', 'am', 'kill', PAKET)
bekle(lambda: not adb('shell', 'pidof', PAKET).strip(), 'uygulama kapanmadı')
isi_calistir()
bekle(lambda: surum() == 2, 'kapalıyken güncellenmedi', 60)
bekle(lambda: bildirimde('Kesimci güncellendi'), 'güncellendi bildirimi gelmedi')
print('tamam: kapalıyken güncelleme')

# Açıkken: sormadan kapatmaz, bildirir; dokununca sorar ve kurar
site_ac()
yayinla(3)
isi_calistir()
bekle(lambda: bildirimde('yeni sürümü hazır'), 'yeni sürüm bildirimi gelmedi')
assert surum() == 2, 'açık uygulama sorulmadan güncellendi'
adb('shell', 'cmd', 'statusbar', 'expand-notifications')
time.sleep(2)
ekran('1-bildirim')
dokun('yeni sürümü hazır')
bekle(lambda: yazi('Şimdi kur') or yazi('ŞİMDİ KUR'), 'güncelleme sorusu çıkmadı')
ekran('2-guncelleme-sorusu')
dokun('Şimdi kur' if yazi('Şimdi kur') else 'ŞİMDİ KUR')
bekle(lambda: surum() == 3, 'dokununca güncellenmedi', 60)
print('tamam: açıkken güncelleme')

assert not cokme(), cokme()
print('TAMAM')
