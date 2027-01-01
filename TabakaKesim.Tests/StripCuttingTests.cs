using TabakaKesim.Models;
using TabakaKesim.Services;

namespace TabakaKesim.Tests;

public class StripCuttingTests
{
    private record Box(double X, double Y, double W, double H);

    private static OptimizationRequest Request(params (double En, double Boy, int Adet)[] parts) => new()
    {
        Sheet = new StockSheet { Width = 2800, Height = 2100, KerfSize = 3 },
        Parts = parts.Select(p => new Part { Width = p.En, Height = p.Boy, Count = p.Adet }).ToList()
    };

    private static List<CuttingResult> Solve(OptimizationRequest r) => new StripCuttingService().Optimize(r);

    /// <summary>
    /// Adımları gerçek testere gibi uygular: her kesim o anki levhayı bir uçtan öbür uca bölmek zorunda.
    /// Sonunda her parça söylenen adımda, tam ölçüsünde ortaya çıkmış olmalı.
    /// </summary>
    private static void Saw(CuttingResult r)
    {
        const double e = 1e-6;
        double k = r.Sheet.KerfSize;
        var boards = new List<Box> { new(0, 0, r.Sheet.Width, r.Sheet.Height) };
        bool Exists(PlacedPart p) => boards.Any(b =>
            Math.Abs(b.X - p.X) < e && Math.Abs(b.Y - p.Y) < e && Math.Abs(b.W - p.W) < e && Math.Abs(b.H - p.H) < e);

        bool crossStarted = false;
        foreach (var s in r.Steps)
        {
            if (s.Phase == "rip") Assert.False(crossStarted, "Bütün bantlar boy kesiminden önce ayrılmalı");
            if (s.Phase == "cross") crossStarted = true;
            if (s.Phase != "start")
            {
                bool horizontal = s.Axis == "y";
                var board = Assert.Single(boards, b => horizontal
                    ? Math.Abs(b.X - s.X1) < e && Math.Abs(b.X + b.W - s.X2) < e && b.Y < s.Y1 - e && s.Y1 < b.Y + b.H - e
                    : Math.Abs(b.Y - s.Y1) < e && Math.Abs(b.Y + b.H - s.Y2) < e && b.X < s.X1 - e && s.X1 < b.X + b.W - e);
                boards.Remove(board);
                if (horizontal)
                {
                    Assert.Equal(s.Measure, s.Y1 - board.Y, 6);
                    boards.Add(board with { H = s.Y1 - board.Y });
                    boards.Add(board with { Y = s.Y1 + k, H = board.Y + board.H - s.Y1 - k });
                }
                else
                {
                    Assert.Equal(s.Measure, s.X1 - board.X, 6);
                    boards.Add(board with { W = s.X1 - board.X });
                    boards.Add(board with { X = s.X1 + k, W = board.X + board.W - s.X1 - k });
                }
                boards.RemoveAll(b => b.W <= e || b.H <= e);
            }
            foreach (var p in r.Layout) Assert.Equal(s.StepNumber >= p.FinishedAtStep, Exists(p));
        }
        foreach (var o in r.Offcuts)
            Assert.Contains(boards, b => Math.Abs(b.X - o.X) < e && Math.Abs(b.Y - o.Y) < e && Math.Abs(b.W - o.W) < e && Math.Abs(b.H - o.H) < e);
        Assert.Equal(boards.Count, r.Layout.Count + r.Offcuts.Count);
    }

    private static void CheckAllParts(OptimizationRequest request, List<CuttingResult> results)
    {
        foreach (var r in results) Saw(r);
        var placed = results.SelectMany(r => r.Layout).ToList();
        for (int i = 0; i < request.Parts.Count; i++)
        {
            var mine = placed.Where(p => p.PartId == i + 1).ToList();
            Assert.Equal(request.Parts[i].Count, mine.Count);
            Assert.All(mine, p => Assert.Equal((request.Parts[i].Width, request.Parts[i].Height), (p.En, p.Boy)));
        }
    }

    [Fact]
    public void Once_en_bantlari_sonra_boylar_kesilir()
    {
        var request = Request((600, 720, 6), (500, 800, 3));
        var r = Assert.Single(Solve(request));
        CheckAllParts(request, new() { r });
        Assert.Equal(new[] { 600d, 600, 500 }, r.Strips.Select(s => s.Size));
        Assert.All(r.Strips, s => Assert.Equal(2800, s.W)); // bant tabakanın sonuna kadar gider
        Assert.All(r.Layout, p => Assert.Equal(r.Strips[p.StripNumber - 1].Size, p.En));
        Assert.Equal("rip", r.Steps[1].Phase);
        Assert.Equal(600, r.Steps[1].Measure);
    }

    [Fact]
    public void Dik_girilen_tabakada_bant_uzun_kenari_izler()
    {
        var request = Request((600, 2500, 3));
        (request.Sheet.Width, request.Sheet.Height) = (2100, 2800);
        var r = Assert.Single(Solve(request));
        CheckAllParts(request, new() { r });
        Assert.All(r.Strips, s => Assert.Equal(2800, s.H));
    }

    [Fact]
    public void Tam_olan_parca_icin_bos_kesim_yazilmaz()
    {
        var request = Request((2100, 2800, 1));
        var r = Assert.Single(Solve(request));
        CheckAllParts(request, new() { r });
        Assert.Single(r.Steps);
        Assert.Equal(0, r.WastePercent);
    }

    [Fact]
    public void Dar_parca_secenegi_tabaka_kazandirir()
    {
        var request = Request((1100, 2000, 1), (600, 700, 1), (900, 2000, 1), (500, 700, 1));
        Assert.Equal(2, Solve(request).Count);
        request.AllowTrim = true;
        var results = Solve(request);
        Assert.Single(results);
        CheckAllParts(request, results);
        Assert.Contains(results[0].Steps, s => s.Phase == "trim");
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Farkli_malzemeler_ayni_tabakaya_konmaz(bool rotate)
    {
        var request = Request((600, 720, 2), (600, 720, 3), (500, 400, 1));
        request.AllowRotate = rotate;
        request.Parts[0].Material = "Gövde 18 mm";
        request.Parts[1].Material = "Arkalık 8 mm";
        request.Parts[2].Material = " Gövde 18 mm ";
        var results = Solve(request);
        CheckAllParts(request, results);
        Assert.Equal(2, results.Count);
        Assert.Equal(new[] { 1, 3 }, results.Single(r => r.Material == "Gövde 18 mm").Layout.Select(p => p.PartId).Distinct().Order());
        Assert.Equal(new[] { 1, 2 }, results.Select(r => r.Sheet.Id));
    }

    [Fact]
    public void Sigmayan_parca_sessizce_atlanmaz()
    {
        var request = Request((600, 720, 1), (2500, 600, 1));
        var error = Assert.Throws<ArgumentException>(() => Solve(request));
        Assert.Contains("2500x600", error.Message);
        request.AllowRotate = true;
        CheckAllParts(request, Solve(request));
    }

    [Theory]
    [InlineData(0, 500, 1)]
    [InlineData(500, -1, 1)]
    [InlineData(500, 500, 0)]
    [InlineData(500, 500, 1000000)]
    [InlineData(double.NaN, 500, 1)]
    public void Gecersiz_olcu_reddedilir(double en, double boy, int adet) =>
        Assert.Throws<ArgumentException>(() => Solve(Request((en, boy, adet))));

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public void Rastgele_listeler_testerede_kesilebilir(bool rotate, bool trim)
    {
        var random = new Random(7);
        for (int run = 0; run < (rotate ? 4 : 60); run++)
        {
            var request = Request(Enumerable.Range(0, random.Next(1, 12)).Select(_ =>
                (random.Next(5, 90) * 10 + 0.5 * random.Next(2), (double)random.Next(100, 2800), random.Next(1, 9))).ToArray());
            request.AllowRotate = rotate;
            request.AllowTrim = trim;
            CheckAllParts(request, Solve(request));
        }
    }

    [Fact]
    public void Az_parcada_cubuk_sayisi_en_iyi_cozumle_ayni()
    {
        var random = new Random(3);
        for (int run = 0; run < 200; run++)
        {
            var items = Enumerable.Range(0, random.Next(2, 9)).Select(_ => random.Next(150, 700)).ToList();
            Assert.Equal(Exact(items, 0, new()), LinePacker.Pack(items, 1000, 3, 500).Count);
        }

        static int Exact(List<int> items, int index, List<int> room)
        {
            if (index == items.Count) return room.Count;
            int best = int.MaxValue;
            for (int b = 0; b < room.Count; b++)
            {
                if (room[b] < items[index]) continue;
                room[b] -= items[index] + 3;
                best = Math.Min(best, Exact(items, index + 1, room));
                room[b] += items[index] + 3;
            }
            room.Add(1000 - items[index] - 3);
            best = Math.Min(best, Exact(items, index + 1, room));
            room.RemoveAt(room.Count - 1);
            return best;
        }
    }
}
