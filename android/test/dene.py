"""Emülatörde uygulamayı gerçek bir kişi gibi kullanır. Görüntüler ekran/ klasörüne yazılır.

Dokunuşlar gerçektir. Sitenin içi WebView hata ayıklama bağlantısından okunur, çünkü Android'in
ekran dökümü dosya seçiciden dönünce sayfanın eski halinde kalıyor.
"""
import hashlib, json, os, re, shutil, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET
import uiautomator2, websocket

telefon = uiautomator2.connect()
PAKET = 'com.kesimci.app'

def adb(*a):
    return subprocess.run(['adb', *a], capture_output=True, timeout=60).stdout

def ekran(ad):
    os.makedirs('ekran', exist_ok=True)
    open(f'ekran/{ad}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))

def hata(ne):
    ekran('hata')
    print('\n'.join(t for t, _, _ in dugumler() if t))
    print(adb('logcat', '-d', '-s', 'Kesimci').decode(errors='replace'))
    sys.exit('HATA: ' + ne)

def cokme():
    kayit = adb('logcat', '-d', '-s', 'AndroidRuntime:E').decode(errors='replace')
    return kayit if 'Process: ' + PAKET in kayit else ''

def bekle(is_, ne, sure=40):
    son = time.time() + sure
    while True:
        try:
            s = is_()
        except (OSError, websocket.WebSocketException, KeyError, IndexError):
            s = None
        if s: return s
        if c := cokme(): print(c); hata('uygulama çöktü: ' + ne)
        b = yazi("isn't responding") and yazi('Wait')  # emülatörün kendi uygulamaları
        if b and not yazi("Kesimci isn't responding"): tikla((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
        if time.time() > son: hata(ne)
        time.sleep(0.7)

def tikla(x, y):
    adb('shell', 'input', 'tap', str(int(x)), str(int(y)))
    time.sleep(1)

# ---- telefonun kendi ekranları
def dugumler():
    kok = ET.fromstring(telefon.dump_hierarchy())
    return [(f"{n.get('text') or ''} {n.get('content-desc') or ''}".strip(), n.get('class') or '',
             list(map(int, re.findall(r'-?\d+', n.get('bounds') or '')))) for n in kok.iter('node')]

def yazi(s):
    uyan = [(t != s, b) for t, _, b in dugumler() if s in t and len(b) == 4]
    return min(uyan, key=lambda x: x[0])[1] if uyan else None  # birebir aynı yazı önce gelir

def dokun(s, sure=40):
    b = bekle(lambda: yazi(s), f'"{s}" görünmedi', sure)
    tikla((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)

def onde():
    return telefon.app_current()['package']

# ---- site
def js(kod):
    pid = adb('shell', 'pidof', PAKET).decode().split()[0]
    adb('forward', 'tcp:9333', f'localabstract:webview_devtools_remote_{pid}')
    sayfa = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))[0]
    ws = websocket.create_connection(sayfa['webSocketDebuggerUrl'], timeout=10, suppress_origin=True)
    try:
        ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': kod, 'returnByValue': True}}))
        while True:
            c = json.loads(ws.recv())
            if c.get('id') == 1: return c['result']['result'].get('value')
    finally:
        ws.close()

def sitede(s):
    return js(f'document.body.innerText.includes({json.dumps(s)})')

def site_dokun(s):
    """Yazıyı taşıyan düğmeyi ekrana getirip gerçekten dokunur."""
    yer = bekle(lambda: js(f"""(() => {{
        const e = [...document.querySelectorAll('button,label')].filter(x => x.innerText.includes({json.dumps(s)})).pop();
        if (!e) return null;
        e.scrollIntoView({{block: 'center'}});
        const r = e.getBoundingClientRect();
        return [(r.left + r.width / 2) * devicePixelRatio, (r.top + r.height / 2) * devicePixelRatio];
    }})()"""), f'sitede "{s}" düğmesi yok')
    tikla(web[0] + yer[0], web[1] + yer[1])

def liste_sec():
    site_dokun('kesim listesi ekle')
    bekle(lambda: onde() != PAKET, 'dosya seçici açılmadı')
    time.sleep(2)
    ekran('2-dosya-secici')
    if not yazi('liste.csv'):
        dokun('Show roots')
        dokun('Downloads')
    for _ in range(4):  # yavaş emülatör ilk dokunuşu kaçırabiliyor
        if onde() == PAKET: break
        dokun('liste.csv')
        time.sleep(2)
    bekle(lambda: sitede('6 parçayı ekle'), 'seçilen liste okunmadı')

def ac():
    adb('shell', 'am', 'force-stop', PAKET)
    adb('shell', 'am', 'start', '-n', PAKET + '/.AnaEkran')

adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
for izin in ('CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'RECORD_AUDIO'):
    adb('shell', 'pm', 'grant', 'com.android.camera2', 'android.permission.' + izin)
adb('logcat', '-c')
adb('push', 'android/test/liste.csv', '/sdcard/Download/liste.csv')
ac()
bekle(lambda: sitede('Tabaka & Parça'), 'site açılmadı', 90)
web = bekle(lambda: next((b for _, c, b in dugumler() if c == 'android.webkit.WebView'), None), 'WebView yok')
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
site_dokun('Resimden ölçü oku')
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
site_dokun('Resimden ölçü oku')
bekle(lambda: onde() != PAKET, 'resim seçici ikinci kez açılmadı')
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
bekle(lambda: onde() == PAKET, 'vazgeçince uygulamaya dönülmedi')
time.sleep(1)
kayitlar = adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_display_name').decode()
assert kayitlar.count('kesimci-') == 1, 'galeride boş kayıt kaldı: ' + kayitlar
print('tamam: vazgeçme')

# Güncelleme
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
ac()
bekle(lambda: sitede('Tabaka & Parça'), 'güncelleme sonrası site açılmadı', 90)
yayinla(3)
isi_calistir()
bekle(lambda: bildirimde('yeni sürümü hazır'), 'yeni sürüm bildirimi gelmedi')
assert surum() == 2, 'açık uygulama sorulmadan güncellendi'
adb('shell', 'cmd', 'statusbar', 'expand-notifications')
time.sleep(2)
ekran('8-bildirim')
dokun('yeni sürümü hazır')
bekle(lambda: yazi('Şimdi kur') or yazi('ŞİMDİ KUR'), 'güncelleme sorusu çıkmadı')
ekran('9-guncelleme-sorusu')
dokun('Şimdi kur' if yazi('Şimdi kur') else 'ŞİMDİ KUR')
bekle(lambda: surum() == 3, 'dokununca güncellenmedi', 60)
print('tamam: açıkken güncelleme')

# Sunucu yokken anlaşılır ekran
subprocess.run(['pkill', '-f', 'TabakaKesim.dll'])
time.sleep(1)
ac()
bekle(lambda: yazi('Sunucuya ulaşılamadı') and yazi('Yeniden dene'), 'bağlantı hatası ekranı çıkmadı')
ekran('10-sunucu-yok')
dokun('Adresi değiştir')
bekle(lambda: yazi('Bağlan'), 'adres ekranı açılmadı')
ekran('11-adres')

kayit = adb('logcat', '-d', '-s', 'AndroidRuntime:E').decode(errors='replace')
assert PAKET not in kayit, kayit
print('TAMAM')
