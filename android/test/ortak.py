"""Emülatör denemelerinin ortak araçları. Uygulamayı gerçek bir kişi gibi kullanır. Görüntüler ekran/ klasörüne yazılır.

Dokunuşlar gerçektir. Sitenin içi WebView hata ayıklama bağlantısından okunur, çünkü Android'in
ekran dökümü dosya seçiciden dönünce sayfanın eski halinde kalıyor.
"""
import json, os, re, subprocess, sys, time, urllib.request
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
    open('ekran/gunluk.txt', 'wb').write(adb('logcat', '-b', 'all', '-d'))
    print('HATA: ' + ne)
    # Emülatördeki Google Play Hizmetleri yeniden başlarken açık uygulamaları da kapatıyor; calistir.sh bunda bir kez yineler
    olay = adb('logcat', '-b', 'events', '-d').decode(errors='replace')
    sys.exit(75 if re.search(r'am_kill.*' + re.escape(PAKET) + r'.*dying proc com\.google\.android\.gms', olay) else 1)

def cokme():
    kayit = adb('logcat', '-d', '-s', 'AndroidRuntime:E').decode(errors='replace')
    return kayit if 'Process: ' + PAKET in kayit else ''

def bekle(is_, ne, sure=40):
    son = time.time() + sure
    while True:
        try:
            s = is_()
        except (OSError, websocket.WebSocketException, KeyError, IndexError, TypeError):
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

def ac():
    adb('shell', 'am', 'force-stop', PAKET)
    adb('shell', 'am', 'start', '-n', PAKET + '/.AnaEkran')

def site_ac():
    """Uygulamayı baştan açar, site gelene kadar bekler."""
    global web
    ac()
    bekle(lambda: sitede('Kesim planını çıkar'), 'site açılmadı', 90)
    web = bekle(lambda: next((b for _, c, b in dugumler() if c == 'android.webkit.WebView'), None), 'WebView yok')

adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
