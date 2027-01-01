"""Eğitim satırları üretir: MNIST rakamları, çizilmiş el yazısı biçimleri ve yazı tipleriyle
'en x boy = adet' satırları; arkaya defter çizgisi, gürültü ve bulanıklık ekler.
Çıktı mürekkep haritasıdır: 0 kağıt, 1 kalem. Yükseklik 48 nokta."""
import glob, os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

H = 48
CHARS = "0123456789.x= #"  # '#': ölçü olmayan yazı; 0. sınıf boştur
IDX = {c: i + 1 for i, c in enumerate(CHARS)}

# El yazısı biçimleri: birim karede (x sağa, y aşağı) kalem yolları. '~' yumuşak, '-' köşeli.
T = {
 '0': [[('~', [(.5,0),(.1,.25),(.05,.65),(.4,1),(.85,.75),(.9,.3),(.55,.02),(.35,.06)])],
       [('~', [(.6,.05),(.2,.1),(.05,.6),(.4,1),(.95,.6),(.8,.1),(.45,.0)])]],
 '1': [[('-', [(.45,0),(.45,1)])], [('-', [(.1,.35),(.5,0),(.5,1)])],
       [('-', [(.1,.35),(.55,0),(.5,1)]), ('-', [(.1,1),(.95,1)])],
       [('~', [(.1,.3),(.35,.05),(.55,.1),(.5,.5),(.35,.97)]), ('~', [(.0,.95),(.4,.93),(1,1.02)])],
       [('-', [(.0,.55),(.6,0),(.5,1)])]],
 '2': [[('~', [(.05,.25),(.35,.0),(.75,.12),(.7,.45),(.3,.8),(.05,1)]), ('~', [(.05,1),(.5,.95),(1,.98)])],
       [('~', [(.05,.2),(.45,.0),(.8,.2),(.5,.65),(.1,.95),(.2,.8),(.5,.92),(1,1)])],
       [('-', [(.0,.12),(.3,0),(.65,.05),(.6,.4),(.25,.95),(1,.95)])]],
 '3': [[('~', [(.1,.05),(.6,.02),(.75,.2),(.35,.45),(.8,.65),(.6,.97),(.05,.95)])],
       [('-', [(.1,.03),(.8,.0),(.4,.4)]), ('~', [(.4,.4),(.85,.6),(.65,.95),(.05,.95)])],
       [('~', [(.2,.05),(.7,.0),(.55,.25),(.35,.42),(.7,.5),(.6,.8),(.2,1)])]],
 '4': [[('-', [(.45,0),(.02,.6),(.95,.6)]), ('-', [(.65,.3),(.6,1)])],
       [('-', [(.1,0),(.08,.5),(.85,.5)]), ('-', [(.8,.0),(.75,1)])],
       [('~', [(.35,.0),(.08,.25),(.15,.5),(.5,.48),(.8,.35)]), ('-', [(.82,.05),(.72,1)])],
       [('-', [(.7,1),(.7,0),(.02,.65),(1,.65)])],
       [('~', [(.3,.0),(.0,.3),(.2,.5),(.6,.4),(.75,.15)]), ('~', [(.75,.1),(.7,.6),(.75,1)])],
       [('~', [(.1,.05),(.1,.4),(.4,.5),(.75,.3)]), ('~', [(.8,.0),(.75,.5),(.6,1)])]],
 '5': [[('-', [(.85,.02),(.25,.05),(.18,.42)]), ('~', [(.18,.42),(.6,.38),(.85,.65),(.6,.97),(.05,.95)])],
       [('~', [(.9,.03),(.4,.03),(.15,.25),(.35,.45),(.7,.6),(.55,.9),(.05,1)])],
       [('~', [(.9,.0),(.45,.05),(.35,.3),(.6,.5),(.65,.75),(.4,.98),(.0,.92)])],
       [('-', [(.95,.0),(.4,.05),(.3,.35)]), ('~', [(.3,.35),(.6,.55),(.55,.85),(.1,1)])],
       [('-', [(.95,.0),(.3,.08),(.2,.4),(.65,.5)]), ('~', [(.65,.5),(.75,.75),(.5,.98),(.0,.97)])]],
 '6': [[('~', [(.7,.0),(.25,.3),(.05,.7),(.35,1),(.8,.8),(.65,.52),(.2,.6),(.08,.75)])],
       [('~', [(.45,.0),(.15,.45),(.1,.9),(.5,1),(.85,.75),(.55,.5),(.15,.7)])]],
 '7': [[('-', [(.05,.05),(.9,.03),(.35,1)])],
       [('-', [(.05,.08),(.85,.03),(.4,1)]), ('-', [(.15,.52),(.95,.48)])],
       [('~', [(.0,.25),(.1,.06),(.5,.1),(.85,.03)]), ('-', [(.85,.03),(.5,.5),(.3,1)]), ('-', [(.1,.55),(1,.5)])],
       [('-', [(.05,.12),(.7,.05),(.55,1)]), ('~', [(.1,.55),(.6,.48),(1,.5)])],
       # kancalı başlayan, ortası ya da altı çizgili 7
       [('~', [(.05,.3),(.12,.05),(.45,.08),(.8,.0)]), ('~', [(.8,.0),(.7,.5),(.5,1)]), ('-', [(.0,.58),(.95,.52)])],
       [('~', [(.0,.15),(.3,.05),(.7,.1)]), ('-', [(.7,.1),(.15,1)]), ('~', [(.05,.7),(.5,.62),(1.15,.66)])],
       [('-', [(.1,.0),(.1,.15),(.8,.08),(.3,1)]), ('-', [(.1,.6),(1.1,.55)])],
       [('~', [(.0,.2),(.25,.02),(.65,.05),(.7,.3),(.45,.95),(.25,1)]), ('-', [(.05,.5),(.75,.45)])],
       [('-', [(.05,.05),(.85,.0),(.25,1)]), ('-', [(.0,.8),(1,.75)])]],
 '8': [[('~', [(.8,.15),(.45,.0),(.15,.2),(.45,.45),(.85,.75),(.45,1),(.08,.78),(.45,.48),(.8,.2),(.6,.02)])],
       # üstü açık 8
       [('~', [(.1,.1),(.3,.35),(.65,.6),(.7,.88),(.35,1),(.12,.8),(.4,.5),(.75,.2),(1,.0)])],
       [('~', [(.0,.05),(.25,.02),(.3,.3),(.6,.6),(.6,.9),(.3,1),(.1,.8),(.35,.5),(.8,.05),(1.1,.0)])],
       [('~', [(.95,.0),(.55,.3),(.15,.7),(.3,1),(.7,.85),(.55,.55),(.15,.3),(.2,.08),(.5,.05)])],
       [('~', [(.45,.0),(.15,.25),(.5,.48),(.8,.25),(.45,.0)]), ('~', [(.5,.48),(.1,.75),(.45,1),(.85,.75),(.5,.48)])]],
 '9': [[('~', [(.8,.2),(.4,.0),(.1,.25),(.4,.5),(.8,.25),(.78,.15)]), ('-', [(.8,.2),(.7,1)])],
       [('~', [(.8,.15),(.35,.02),(.1,.3),(.5,.5),(.82,.2),(.75,.7),(.45,1),(.1,.95)])]],
 'x': [[('-', [(.05,.05),(.95,.95)]), ('-', [(.95,.0),(.05,1)])],
       [('~', [(.05,.15),(.35,.2),(.6,.85),(.95,.85)]), ('-', [(.9,.05),(.1,.95)])],
       # sağ ucu kıvrılan çarpı
       [('~', [(.0,.05),(.45,.5),(.85,.7),(.95,.45),(.75,.4),(.4,.65),(.1,1)])],
       # tek çizgide, alfa gibi yazılan çarpı
       [('~', [(.0,.05),(.35,.05),(.5,.4),(.2,.95),(.05,.75),(.5,.45),(.8,.95),(1.1,1.0)])],
       [('~', [(.95,.0),(.6,.5),(.2,.95),(.0,.75),(.25,.45),(.55,.6),(.75,.95),(1.15,1.05)])],
       [('~', [(.15,.1),(.45,.0),(.6,.3),(.3,.85),(.05,.95),(.1,.7),(.5,.65),(.9,1),(1.2,.9)])]],
 '=': [[('-', [(.0,.3),(1,.25)]), ('-', [(.0,.72),(1,.7)])], [('-', [(.0,.2),(.9,.25)]), ('-', [(.1,.8),(1,.75)])],
       [('~', [(.0,.15),(.7,.1),(.25,.75),(1,.8)])], [('-', [(.0,.2),(.7,.15),(.15,.8),(1,.78)])],
       [('-', [(.0,.5),(1,.48)])], [('-', [(.45,.15),(.5,.2)]), ('-', [(.45,.8),(.5,.85)])],
       [('-', [(.0,.5),(1,.5)]), ('-', [(.7,.25),(1,.5),(.7,.75)])]],
 '.': [[('-', [(.4,.9),(.5,1)])], [('-', [(.5,.8),(.3,1.2)])]],
}

def smooth(p):
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, 7)[:-1, None]
    out = [0.5 * (2*b + (c-a)*t + (2*a-5*b+4*c-d)*t**2 + (3*b-a-3*c+d)*t**3)
           for a, b, c, d in zip(p, p[1:], p[2:], p[3:])]
    return np.vstack(out + [p[-2:-1]])

def strokes(r, paths, h, w, thick, jitter=.055):
    """Kalem yollarını h yüksekliğinde çizer; kenar payı pad."""
    pad = int(h * .35) + 3
    im = np.zeros((h + 2 * pad, int(w * 1.3) + 2 * pad), np.uint8)
    for kind, pts in paths:
        p = np.array(pts, float) + r.normal(0, jitter, (len(pts), 2))
        if kind == '~': p = smooth(p)
        p = (p * [w, h] + pad) * 16
        cv2.polylines(im, [p.astype(np.int32)], False, int(r.integers(200, 256)), thick, cv2.LINE_AA, 4)
    return im

def trim(im):
    ys, xs = np.where(im > 60)
    return im[ys.min():ys.max()+1, xs.min():xs.max()+1] if len(ys) else im[:1, :1]

class Gen:
    def __init__(self, seed, digits, labels):
        self.r = np.random.default_rng(seed)
        self.by = [digits[labels == d] for d in range(10)]
        # Kullanıcının gönderdiği üç sayfadan ayrılmış işaretler (karakter_sıra: '7_10', '7_b2', '7_c143'; b ve c öteki sayfalar)
        own = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ornekler.npz'))
        self.own = [{}, {}, {}]
        for k in own.files: self.own['bc'.find(k[2]) + 1].setdefault(k[0], []).append(own[k])
        # İsteğe bağlı: gerçek fotoğraflardan etiketli satır kesitleri (müşteri listesi olabilir, depoya konmaz)
        self.real = []
        path = os.environ.get('GERCEK_SATIRLAR')
        if path:
            d = np.load(path, allow_pickle=False)
            self.real = [(d[f'i{k}'], str(t)) for k, t in enumerate(d['etiket'])]
        names = 'arial calibri times consola verdana comic comicbd segoepr segoeprb segoesc segoescb Inkfree lucon'.split()
        self.fonts = [ImageFont.truetype(f'C:/Windows/Fonts/{n}.ttf', 64) for n in names]
        self.hand = self.fonts[5:12]

    def font_glyph(self, text, font):
        box = font.getbbox(text)
        im = Image.new('L', (box[2] + 12, 110))
        ImageDraw.Draw(im).text((6, 10), text, 255, font)
        return np.array(im)

    def glyph(self, c, h, thick, src, style):
        """(görüntü, dikey konum) döner; konum 0 rakamın üstü, 1 altıdır."""
        r = self.r
        own = self.own[style['page']]
        if src == 'pen' and c in own and r.random() < style['own']:
            g = own[c][r.integers(len(own[c]))]
            ref = 92 if style['page'] < 2 else 102  # o sayfadaki rakam boyu
            k = 1
            if c in '.x=': k = np.clip(g.shape[0] / ref * r.uniform(.8, 1.6 if c == '.' and style['page'] < 2 else 1.2), .08, 1.1)
            hh = max(3, int(h * k)); w = max(2, int(g.shape[1] * hh / g.shape[0] * r.uniform(.8, 1.2)))
            g = cv2.GaussianBlur(g, (0, 0), r.uniform(.5, 1 if c == '.' else 4)).astype(float)
            g = np.clip((g - r.uniform(40, 130)) * r.uniform(1.5, 5) + 110, 0, 255).astype(np.uint8)  # kalem kalınlığı
            # hafif dalgalandır
            dx, dy = (cv2.resize(r.normal(0, g.shape[0] * .035, (4, 4)).astype(np.float32), g.shape[::-1], interpolation=cv2.INTER_CUBIC) for _ in 'xy')
            yy, xx = np.mgrid[:g.shape[0], :g.shape[1]].astype(np.float32)
            g = trim(cv2.remap(g, xx + dx, yy + dy, cv2.INTER_LINEAR))
            if min(g.shape) >= 2:
                g = cv2.resize(g, (w, hh), interpolation=cv2.INTER_AREA)
                return self.warp(g, style), (r.uniform(.4, .72) if c == '.' and style['page'] == 2 else 1 - k * r.uniform(.5, 1.1) if c == '.' else r.uniform(.15, .75) if c == '=' else 1 - k + r.uniform(-.2, .2) if c == 'x' else 0)
        if c in '0123456789':
            if src == 'font':
                g = trim(self.font_glyph(c, style['font']))
            elif r.random() < style['mnist']:
                a = self.by[int(c)]
                g = cv2.resize(a[r.integers(len(a))], None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
                g = cv2.GaussianBlur(g, (0, 0), 2)
                # eşik kalem kalınlığını değiştirir
                g = np.clip((g.astype(float) - r.uniform(40, 190)) * 6 + 128, 0, 255).astype(np.uint8)
                g = trim(g)
                if min(g.shape) < 5: return self.glyph(c, h, thick, 'pen', {**style, 'mnist': 0})
            else:
                v = T[c]
                w = h * r.uniform(.45, .85) * (.55 if c == '1' else 1)
                g = trim(strokes(r, v[style['var'][c] % len(v) if r.random() < .8 else r.integers(len(v))], h, w, thick))
                return self.warp(g, style), 0
            f = h / g.shape[0]
            w = max(2, int(g.shape[1] * f * r.uniform(.8, 1.15)))
            g = cv2.resize(g, (w, h), interpolation=cv2.INTER_AREA)
            return (g if src == 'font' else self.warp(g, style)), 0
        if src == 'font':
            sym = {'x': style['xs'], '=': style['es'], '.': style['ds']}[c]
            full = self.font_glyph(sym, style['font']); ref = self.font_glyph('0', style['font'])
            ys = np.where(ref.max(1) > 60)[0]; top, hh = ys[0], ys[-1] - ys[0] + 1
            yy = np.where(full.max(1) > 60)[0]
            g = trim(full); f = h / hh
            g = cv2.resize(g, (max(2, int(g.shape[1]*f)), max(2, int(g.shape[0]*f))), interpolation=cv2.INTER_AREA)
            return g, (yy[0] - top) / hh
        v = T[c]; p = v[style['var'][c] % len(v) if r.random() < .8 else r.integers(len(v))]
        if c == 'x':
            k = r.uniform(.5, 1.05); g = trim(strokes(r, p, max(6, int(h*k)), h*k*r.uniform(.7, 1.25), thick)); return self.warp(g, style), 1 - k + r.uniform(-.15, .2)
        if c == '=':
            k = r.uniform(.2, .55); g = trim(strokes(r, p, max(5, int(h*k)), h*r.uniform(.25, .7), thick, .06)); return g, r.uniform(.3, .75)
        if style['tick']:  # virgül yerine kısa dik çizgi: 99ı5
            k = r.uniform(.2, .48); g = trim(strokes(r, [('~', [(.6, 0), (.5, .5), (.35, 1)])], max(4, int(h * k)), h * k * r.uniform(.1, .8), thick))
            return g, r.uniform(.42, .8)
        s = h * r.uniform(.25, .5)
        g = trim(strokes(r, [(a, [((x-.4)*.25+.4, (y-1)*.5+1) for x, y in q]) for a, q in p], max(4, int(s)), s, thick + int(r.integers(0, 2))))
        return g, 1 - g.shape[0] / h * r.uniform(.5, 1.1)

    def warp(self, g, style):
        r = self.r; h, w = g.shape
        s = style['slant'] + r.normal(0, .06); pad = int(abs(s) * h) + 2
        M = np.array([[1, s, pad - (s * h if s > 0 else 0) + 0], [r.normal(0, .05), 1, 2]], np.float32)
        g = cv2.warpAffine(g, M, (w + 2 * pad, h + 4))
        xs = np.where(g.max(0) > 40)[0]
        return g[:, xs[0]:xs[-1]+1] if len(xs) else g

    def number(self, size):
        r = self.r
        n = r.choice([1, 2, 3, 4], p=[.05, .4, .4, .15]) if size else r.choice([1, 2, 3], p=[.72, .25, .03])
        s = str(r.integers(1, 10)) + ''.join(str(r.integers(0, 10) if r.random() < .75 else 0) for _ in range(n - 1))
        if size and n < 4 and r.random() < .28: s += '.' + str(r.integers(1, 10)) + (str(r.integers(0, 10)) if r.random() < .1 else '')
        return s

    def label(self):
        r = self.r; u = r.random()
        if u < .06: return ''
        if u < .16: return '#' * r.integers(1, 4)
        if u < .22: return self.number(r.random() < .6)
        a, b, c = self.number(1), self.number(1), self.number(0)
        if u < .30: return f'{a}x{b}'
        if u < .36: return f'{a}x{b} {c}'
        if u < .42: return f'{a} {b} {c}'
        if u < .47: return f'{a}x{b}={c}#'
        if u < .50: return f'#{a}x{b}={c}'
        if u < .62: return f'{a}x{b}={c}' + '#' * r.integers(1, 3)
        if u < .68: return f'#{a}x{b}={c}'
        return f'{a}x{b}={c}'

    def word(self, h, thick, style):
        r = self.r
        if r.random() < .22:  # defter teli, tuş, gölge gibi koyu lekeler
            w = int(h * r.uniform(.6, 2.2)); g = np.zeros((h, w), np.uint8)
            for _ in range(r.integers(2, 7)):
                c = (int(r.integers(0, w)), int(r.integers(0, h))); v = int(r.integers(60, 256))
                if r.random() < .5: cv2.ellipse(g, c, (int(w * r.uniform(.1, .6)) + 1, int(h * r.uniform(.05, .4)) + 1), r.uniform(0, 180), 0, 360, v, int(r.choice([-1, 2, 5, 9])))
                else: cv2.fillPoly(g, [(r.random((4, 2)) * [w, h]).astype(np.int32)], v)
            return trim(g)
        if r.random() < .35:  # el yazısı sözcük: soldan sağa giden dalgalı çizgi
            n = int(r.integers(5, 16)); x = np.cumsum(r.uniform(-.25, 1, n)); y = np.where(np.arange(n) % 2, r.uniform(.3, .6, n), r.uniform(.8, 1, n)) - (r.random(n) < .2) * .5
            w = h * n * r.uniform(.12, .28); p = np.stack([(x - x.min()) / (np.ptp(x) + 1e-3), y], 1)
            paths = [('~', p)]
            if r.random() < .5: paths.append(('-', [(0, 0), (.02, 1)]))  # baş harfin dik çizgisi
            return trim(strokes(r, paths, h, w, thick, .01))
        if r.random() < .25:  # karalama
            p = np.cumsum(r.normal(0, .3, (r.integers(4, 12), 2)) + [.08, 0], 0); p = (p - p.min(0)) / (np.ptp(p, 0) + 1e-3)
            return trim(strokes(r, [('~' if r.random() < .7 else '-', p)], h, h * r.uniform(.5, 3), thick))
        pool = 'adetADETcmboyenkapakrafyansırtçekmeceşğüöıİMNRSTuvzgjhlopBCDFGHKLPUVYZwqWQ:()/%'
        s = ''.join(r.choice(list(pool), r.integers(2, 9))) if r.random() < .5 else str(r.choice(['adet','ad.','mm','cm','Raf','Kapak','yan','sırt','Çekmece','Mutfak','dolap','tane','Tarih','www','Ctrl','boy','en','Not:']))
        g = trim(self.font_glyph(s, self.fonts[r.integers(len(self.fonts))] if r.random() < .4 else self.hand[r.integers(len(self.hand))]))
        h = int(h * r.uniform(.7, 1.2))
        return cv2.resize(g, (max(3, int(g.shape[1] * h / g.shape[0])), h), interpolation=cv2.INTER_AREA)

    def render(self, text):
        r = self.r; S = 2  # iki kat büyük çiz, sonra küçült
        h = int(r.uniform(16, 36) * S); thick = max(1, int(round(h * r.uniform(.035, .15))))
        src = 'font' if r.random() < .2 else 'pen'
        style = dict(page=int(r.choice(3, p=[.38, .22, .4])), font=self.fonts[r.integers(len(self.fonts))], own=.85 if r.random() < .5 else 0., tick=r.random() < .4, mnist=r.choice([0., .4, .9]), slant=r.normal(-.08, .16),
                     var={c: int(r.integers(60)) for c in T}, xs=str(r.choice(['x','X','×','*'])), es=str(r.choice(['=','-',':','='])), ds=str(r.choice(['.',','])))
        tight = r.uniform(-.02, .28); gap = r.uniform(.12, 1.3); wob = r.uniform(0, .1)
        items, x, y, drift = [], h * (r.uniform(.1, 1.1) if r.random() < .85 else r.uniform(1, 4)), 0., r.normal(0, .02)
        prev = None
        for c in text:
            if c == ' ':
                x += h * r.uniform(1.0, 2.8); prev = None; continue
            hh = max(8, int(h * r.uniform(.82, 1.12))) if src == 'pen' else h
            if c == '#': g, off = self.word(hh, thick, style), r.uniform(-.1, .2)
            else: g, off = self.glyph(c, hh, thick, src, style)
            if prev is not None:
                num = '0123456789.'
                x += h * (max(-.03, tight + r.normal(0, .05)) if prev in num and c in num else max(.3 if src == 'pen' and 'x' in (prev, c) else .06, gap * r.uniform(.5, 1.5)))
            y += drift * h + r.normal(0, wob * .5) * h if src == 'pen' else 0
            y = float(np.clip(y, -.22 * h, .22 * h))
            items.append((g, x, y + off * h)); x += g.shape[1]; prev = c
        W = int(x + h * (r.uniform(.1, 1.1) if r.random() < .8 else r.uniform(1, 5))) if items else int(h * r.uniform(2, 9))
        W = max(W, 2 * h); HH = H * S
        ink = np.zeros((HH, W), np.float32); cy = (HH - h) / 2 + r.normal(0, .06) * h
        def put(g, x, y, k=1.):
            x, y = int(x), int(y); gh, gw = g.shape
            x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + gw), min(HH, y + gh)
            if x1 > x0 and y1 > y0:
                ink[y0:y1, x0:x1] = np.maximum(ink[y0:y1, x0:x1], g[y0-y:y1-y, x0-x:x1-x] / 255. * k)
        for g, gx, gy in items: put(g, gx, cy + gy, r.uniform(.7, 1) if src == 'pen' and r.random() > .04 else r.uniform(.45, .8) if src == 'pen' else 1)
        # üst ve alt satırlardan taşan parçalar
        for side in (-1, 1):
            if r.random() < .35:
                off = h * r.uniform(1.25, 1.7) * side
                px = r.uniform(0, h)
                while px < W:
                    g, o = self.glyph(str(r.choice(list('0123456789x='))), h, thick, 'pen', style); put(g, px, cy + off + o * h); px += g.shape[1] + h * r.uniform(.1, 1.2)
        # defter çizgisi
        u = r.random()
        if u < .65:
            bg = np.zeros_like(ink); step = h * r.uniform(.5, 2.2); k = r.uniform(.06, .5); t = int(r.integers(1, 4)); sl = r.normal(0, .012)
            dash = r.random() < .5; d = max(3, int(h * r.uniform(.08, .3)))
            yy = r.uniform(0, step)
            while yy < HH:
                cv2.line(bg, (0, int(yy)), (W, int(yy + sl * W)), k, t, cv2.LINE_AA); yy += step
            if dash: bg[:, (np.arange(W) // d) % 3 == 0] = 0
            if u < .45:
                v = np.zeros_like(ink); xx = r.uniform(0, step)
                while xx < W: cv2.line(v, (int(xx), 0), (int(xx - sl * HH), HH), k, t, cv2.LINE_AA); xx += step
                if dash: v[(np.arange(HH) // d) % 3 == 0] = 0
                bg = np.maximum(bg, v)
            ink = np.maximum(ink, bg) if r.random() < .5 else np.clip(ink + bg * .6, 0, 1)
        if r.random() < .08:  # kenarda koyu dikey çizgi, tel ya da gölge
            xx = int(r.choice([r.uniform(0, h*.15), W - r.uniform(0, h*.15)])); ink[:, max(0, xx-3):xx+3] = r.uniform(.3, 1)
        ang = r.normal(0, 1.1)
        M = cv2.getRotationMatrix2D((W/2, HH/2), ang, 1); ink = cv2.warpAffine(ink, M, (W, HH), borderMode=cv2.BORDER_REPLICATE)
        ink = cv2.GaussianBlur(ink, (0, 0), r.uniform(.4, 2.2))
        w = max(24, int(W / S * r.uniform(.9, 1.1)))
        if r.random() < .35:  # küçük çekilmiş resim
            f = r.uniform(.3, .8); ink = cv2.resize(ink, (max(8, int(w*f)), int(H*f)), interpolation=cv2.INTER_AREA)
            ink = ink + r.normal(0, .03, ink.shape).astype(np.float32)
        ink = cv2.resize(ink, (w, H), interpolation=cv2.INTER_AREA if ink.shape[0] > H else cv2.INTER_CUBIC)
        ink += r.normal(0, r.uniform(0, .07), ink.shape) + r.uniform(-.03, .06)
        if r.random() < .3:
            q = cv2.imencode('.jpg', np.clip(255 - ink * 200, 0, 255).astype(np.uint8), [1, int(r.integers(25, 80))])[1]
            ink = (255 - cv2.imdecode(q, 0).astype(np.float32)) / 200
        ink = normalize(np.clip(ink, 0, 1))
        return ink * np.float32(r.uniform(.4, 1)) if r.random() < .2 else ink  # yanda koyu leke varsa yazı soluk kalır

    def augment(self, im):
        """Gerçek kesiti biraz büyütür, kaydırır, soldurur."""
        r = self.r; h, w = im.shape; f = r.uniform(.72, 1.18); g = f * r.uniform(.85, 1.15)
        W = max(24, int(w * g)); sh = r.normal(0, .1)
        M = np.array([[g, sh, -sh * H / 2], [r.normal(0, .012), f, H / 2 * (1 - f) + r.normal(0, 1.8)]], np.float32)
        a = cv2.warpAffine(im.astype(np.float32) / 255, M, (W, H), flags=cv2.INTER_AREA if f < 1 else cv2.INTER_CUBIC)
        n = W // 24 + 2  # hafif dalgalanma
        dx, dy = (cv2.resize(r.normal(0, .9, (3, n)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) for _ in 'xy')
        yy, xx = np.mgrid[:H, :W].astype(np.float32); a = cv2.remap(a, xx + dx, yy + dy, cv2.INTER_LINEAR)
        u = r.random()
        if u < .3: a = cv2.GaussianBlur(a, (0, 0), r.uniform(.3, 1.1))
        elif u < .45: a = cv2.dilate(a, np.ones((2, 2)))
        a = np.clip(a, 0, 1) ** r.uniform(.65, 1.5) + r.normal(0, r.uniform(0, .05), a.shape)
        return (normalize(np.clip(a, 0, 1)) * np.float32(r.uniform(.5, 1) if r.random() < .3 else 1)).astype(np.float32)

    def sample(self):
        while True:
            if self.real and self.r.random() < .2:
                im, t = self.real[self.r.integers(len(self.real))]; im = self.augment(im)
                if im.shape[1] <= 720: return im, t
                continue
            t = self.label(); im = self.render(t)
            if im.shape[1] <= 720: return im, t

def normalize(ink):
    """Tarayıcıdaki ile aynı: en koyu %2 kalem rengi sayılır."""
    p = np.sort(ink.ravel())[int(ink.size * .98)]
    return np.clip(ink / max(p, .12), 0, 1).astype(np.float32)
