"""Emülatörde uygulamayı gerçek bir kişi gibi kullanır. Görüntüler ekran/ klasörüne yazılır."""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

def adb(*a, **k):
    return subprocess.run(['adb', *a], capture_output=True, timeout=60, **k).stdout

def ekran(ad):
    os.makedirs('ekran', exist_ok=True)
    open(f'ekran/{ad}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))

def dugumler():
    adb('shell', 'rm', '-f', '/sdcard/u.xml')
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    try:
        kok = ET.fromstring(adb('exec-out', 'cat', '/sdcard/u.xml'))
    except ET.ParseError:
        return []
    return [(f"{n.get('text') or ''} {n.get('content-desc') or ''}".strip(), list(map(int, re.findall(r'\d+', n.get('bounds'))))) for n in kok.iter('node')]

def bul(yazi, sure=60, kaydir=False):
    son = time.time() + sure
    while time.time() < son:
        hepsi = dugumler()
        # "Uygulama yanıt vermiyor" gibi emülatör pencerelerini geç
        for t, b in hepsi:
            if t == 'Wait':
                adb('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
        for t, b in hepsi:
            if yazi in t and b[3] - b[1] > 8 and b[2] > b[0]:
                return b
        if kaydir:
            adb('shell', 'input', 'swipe', '500', '1400', '500', '900', '300')
        time.sleep(1)
    ekran('hata')
    print('\n'.join(t for t, _ in dugumler() if t))
    sys.exit(f'HATA: "{yazi}" görünmedi')

def dokun(yazi, **k):
    b = bul(yazi, **k)
    adb('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
    time.sleep(2)

def ac():
    adb('shell', 'am', 'force-stop', 'com.kesimci.app')
    adb('shell', 'am', 'start', '-n', 'com.kesimci.app/.AnaEkran')

adb('logcat', '-c')
adb('push', 'android/test/liste.csv', '/sdcard/Download/liste.csv')
ac()
bul('Tabaka & Parça', sure=120)
ekran('1-acilis')

dokun('kesim listesi ekle', kaydir=True)
time.sleep(3)
ekran('2-dosya-secici')
if not any('liste.csv' in t for t, _ in dugumler()):
    dokun('Show roots')
    dokun('Downloads')
dokun('liste.csv')
bul('6 parçayı ekle')
ekran('3-liste-okundu')

# Geri tuşu uygulamadan çıkarmaz, pencereyi kapatır
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
time.sleep(2)
assert not any('6 parçayı ekle' in t for t, _ in dugumler()), 'geri tuşu pencereyi kapatmadı'
dokun('kesim listesi ekle')
dokun('liste.csv')
dokun('6 parçayı ekle', kaydir=True)
bul('Adım 1 /', kaydir=True)
ekran('4-kesim-plani')

for _ in range(8):
    if any('Resimden ölçü oku' in t for t, _ in dugumler()): break
    adb('shell', 'input', 'swipe', '500', '600', '500', '1500', '300')
dokun('Resimden ölçü oku')
time.sleep(3)
ekran('5-resim-secici')
onde = adb('shell', 'dumpsys', 'activity', 'activities').decode(errors='replace')
assert re.search(r'(ResumedActivity|mCurrentFocus).*(hooser|esolver|ntentresolver|ocumentsui|photopicker)', onde), 'resim seçici açılmadı'
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
time.sleep(2)
bul('Resimden ölçü oku')  # vazgeçince uygulamaya dönülür

# Sunucu yokken anlaşılır ekran
subprocess.run(['pkill', '-f', 'TabakaKesim.dll|TabakaKesim/bin'])
time.sleep(2)
ac()
bul('Sunucuya ulaşılamadı')
bul('Yeniden dene')
ekran('6-sunucu-yok')

kayit = adb('logcat', '-d', '-s', 'AndroidRuntime:E').decode(errors='replace')
assert 'com.kesimci.app' not in kayit, kayit
print('TAMAM')
