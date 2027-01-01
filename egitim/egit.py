"""Ölçü satırı okuyan küçük ağı eğitir ve tarayıcı için tek dosyaya yazar.

python egit.py <mnist klasörü> <dakika>   (gerekli: torch numpy pillow opencv-python-headless)
MNIST klasöründe mnist.npz ve mnistt.npz (x, y) bulunmalı.
GERCEK_SATIRLAR=dosya.npz verilirse gerçek satır kesitleri de kullanılır.
"""
import json, os, struct, sys, time
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F
from torch.utils.data import IterableDataset, DataLoader
from veri import Gen, IDX, CHARS, H

def conv(i, o, k, s=1, g=1, p=None):
    p = tuple(x // 2 for x in k) if p is None else p
    return nn.Sequential(nn.Conv2d(i, o, k, s, p, groups=g, bias=False), nn.BatchNorm2d(o), nn.ReLU())

def sep(i, o, k=(3, 3), s=1):
    return [conv(i, i, k, s, i), conv(i, o, (1, 1))]

class Net(nn.Module):
    """Yalnızca evrişim; yükseklik 48 -> 1, genişlik 4'te bire iner."""
    def __init__(s):
        super().__init__()
        s.f = nn.Sequential(conv(1, 24, (5, 5), 2), *sep(24, 48), *sep(48, 64, s=2), *sep(64, 64), *sep(64, 96, s=(2, 1)), *sep(96, 96),
                            conv(96, 96, (6, 1), 1, 96, (0, 0)), conv(96, 160, (1, 1)),
                            *sep(160, 160, (1, 5)), *sep(160, 160, (1, 5)), *sep(160, 160, (1, 7)))
        s.drop = nn.Dropout(.1)
        s.o = nn.Conv2d(160, len(CHARS) + 1, 1)
    def forward(s, x): return s.o(s.drop(s.f(x)))[:, :, 0].permute(2, 0, 1)

class Data(IterableDataset):
    def __init__(s, path, seed, bs): s.path, s.seed, s.bs = path, seed, bs
    def __iter__(s):
        import cv2; cv2.setNumThreads(1)
        i = torch.utils.data.get_worker_info()
        d = np.load(s.path); g = Gen([s.seed, i.id if i else 0], d['x'], d['y'])
        while True:
            pool = sorted((g.sample() for _ in range(s.bs * 6)), key=lambda a: a[0].shape[1])  # benzer genişlikler bir arada
            for b in g.r.permutation(6): yield collate(pool[b * s.bs:(b + 1) * s.bs])

def collate(b):
    w = (max(a.shape[1] for a, _ in b) + 7) // 8 * 8
    x = np.zeros((len(b), 1, H, w), np.float32)
    for i, (a, _) in enumerate(b): x[i, 0, :, :a.shape[1]] = a
    return (torch.from_numpy(x), torch.tensor([IDX[c] for _, t in b for c in t]), torch.tensor([len(t) for _, t in b]),
            torch.tensor([(a.shape[1] + 3) // 4 for a, _ in b]), [t for _, t in b])

def greedy(lp, n):
    out = []
    for i in range(lp.shape[1]):
        p = lp[:n[i], i].argmax(1).tolist()
        out.append(''.join(CHARS[c - 1] for j, c in enumerate(p) if c and (j == 0 or p[j - 1] != c)))
    return out

def export(net, path):
    """Başlık (json) + 8 bit ağırlıklar. Toplu normalleştirme evrişimin içine katlanır."""
    mods = []
    for m in net.f:
        c, b = m[0], m[1]; k = b.weight / torch.sqrt(b.running_var + b.eps)
        mods.append((c, c.weight * k[:, None, None, None], b.bias - b.running_mean * k, True))
    mods.append((net.o, net.o.weight, net.o.bias, False))
    head, blob = [], b''
    for c, w, b, relu in mods:
        w, b = w.detach().cpu().numpy(), b.detach().cpu().numpy().astype('<f4')
        s = np.maximum(np.abs(w).reshape(len(w), -1).max(1), 1e-9) / 127
        q = np.round(w / s[:, None, None, None]).astype(np.int8)
        head.append(dict(i=c.in_channels, o=c.out_channels, k=list(c.kernel_size), s=list(c.stride), p=list(c.padding), dw=c.groups > 1, relu=relu))
        blob += s.astype('<f4').tobytes() + b.tobytes() + q.tobytes()
    h = json.dumps(dict(chars=CHARS, height=H, layers=head)).encode(); h += b' ' * (-len(h) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<I', len(h)) + h + blob)

if __name__ == '__main__':
    root, minutes = sys.argv[1], float(sys.argv[2]); dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    torch.manual_seed(1); net = Net().to(dev); print(dev, sum(p.numel() for p in net.parameters()), flush=True)
    dl = iter(DataLoader(Data(f'{root}/mnist.npz', int(time.time()), 64), None, num_workers=8, persistent_workers=True, prefetch_factor=8))
    os.environ.pop('GERCEK_SATIRLAR', None)  # sınav satırlarına eğitim kesiti karışmasın
    tg = iter(Data(f'{root}/mnistt.npz', 7, 64)); test = [next(tg) for _ in range(24)]
    if len(sys.argv) > 3: net.load_state_dict(torch.load(sys.argv[3], map_location=dev))
    peak = 3e-3 if len(sys.argv) <= 3 else 1e-3
    opt = torch.optim.AdamW(net.parameters(), peak, weight_decay=1e-2); t0 = time.time(); last = t0; it = 0; tot = 0
    while (u := (time.time() - t0) / 60 / minutes) < 1:
        for g in opt.param_groups: g['lr'] = peak * min(1, (it + 1) / 300) * (0.5 + 0.5 * np.cos(np.pi * u)) + 1e-5
        x, y, yl, n, _ = next(dl); lp = net(x.to(dev)).log_softmax(2)
        loss = F.ctc_loss(lp, y.to(dev), n.clamp(max=lp.shape[0]), yl, zero_infinity=True)
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 2); opt.step(); tot += loss.item() if it % 10 == 0 else 0; it += 1
        if time.time() - last > 60 or (time.time() - t0) / 60 >= minutes:
            net.eval(); ok = al = 0
            with torch.no_grad():
                for x, _, _, n, t in test: ok += sum(a == b for a, b in zip(greedy(net(x.to(dev)).cpu(), n), t)); al += len(t)
            net.train(); last = time.time()
            print(f'{(last - t0) / 60:.1f}dk adım {it} kayıp {loss.item():.3f} satır doğruluğu {ok / al:.3f}', flush=True)
            torch.save(net.state_dict(), f'{root}/net.pt')
    net.eval(); export(net, f'{root}/rakam.bin'); torch.save(net.state_dict(), f'{root}/net.pt')
    with torch.no_grad():
        for i, (x, _, _, n, t) in enumerate(test):
            for a, b in zip(greedy(net(x.to(dev)).cpu(), n), t):
                if a != b and i < 8: print(b, '->', a)
