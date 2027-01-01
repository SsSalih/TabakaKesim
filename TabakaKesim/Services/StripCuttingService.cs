using System.Diagnostics;
using System.Globalization;
using TabakaKesim.Models;

namespace TabakaKesim.Services;

/// <summary>
/// Yatar daire / CNC ebatlama sırası:
/// 1) tabaka, parçaların enine göre bir uçtan öbür uca bantlara ayrılır,
/// 2) her bant, parçaların boyuna göre enlemesine kesilir.
/// Hiçbir kesim levhanın ortasında durmaz.
/// </summary>
public class StripCuttingService
{
    private const int MaxParts = 2000;
    private const double Unit = 10; // hesap 0,1 mm duyarlıkta tam sayıyla yapılır

    private record Piece(int Id, int En, int Boy, bool Rotated);
    private record StripPlan(int Size, List<Piece> Pieces);
    private record Plan(List<List<StripPlan>> Sheets, int StripLength, int SheetDepth, bool AlongX)
    {
        // Önce tabaka sayısı, sonra harcanan bant alanı, sonra bant sayısı
        public (int, long, int) Score { get; } = (
            Sheets.Count,
            Sheets.Sum(s => s.Sum(b => (long)b.Size * StripLength)),
            Sheets.Sum(s => s.Count));
    }

    /// <exception cref="ArgumentException">Ölçüler geçersizse veya parça tabakaya sığmıyorsa.</exception>
    public List<CuttingResult> Optimize(OptimizationRequest request)
    {
        var sheet = request.Sheet;
        if (!(sheet.Width > 0 && sheet.Height > 0 && sheet.Width <= 20000 && sheet.Height <= 20000))
            throw new ArgumentException("Tabaka ölçüsü geçersiz.");
        if (!(sheet.KerfSize >= 0 && sheet.KerfSize <= 50))
            throw new ArgumentException("Testere payı 0 ile 50 mm arasında olmalı.");
        if (request.Parts.Count == 0)
            throw new ArgumentException("Parça listesi boş olamaz.");
        if (request.Parts.Any(p => !(p.Width >= 1 && p.Height >= 1) || p.Count < 1))
            throw new ArgumentException("Parçaların eni, boyu ve adedi en az 1 olmalı.");
        if (request.Parts.Sum(p => (long)p.Count) > MaxParts)
            throw new ArgumentException($"Bir seferde en çok {MaxParts} parça hesaplanabilir.");

        int longSide = ToUnit(Math.Max(sheet.Width, sheet.Height));
        int shortSide = ToUnit(Math.Min(sheet.Width, sheet.Height));
        int kerf = ToUnit(sheet.KerfSize);
        bool longIsX = sheet.Width >= sheet.Height;

        bool FitsStraight(Part p) => ToUnit(p.Width) <= shortSide && ToUnit(p.Height) <= longSide;
        bool FitsTurned(Part p) => ToUnit(p.Height) <= shortSide && ToUnit(p.Width) <= longSide;

        var tooBig = request.Parts.Where(p => !FitsStraight(p) && !(request.AllowRotate && FitsTurned(p))).ToList();
        if (tooBig.Count > 0)
        {
            var list = string.Join(", ", tooBig.Select(p => $"{Mm(p.Width)}x{Mm(p.Height)}").Distinct());
            var hint = tooBig.All(FitsTurned) ? " \"Parçalar döndürülebilir\" seçeneğini açarsanız sığar." : "";
            throw new ArgumentException($"Tabakaya sığmayan parça var (en x boy): {list}.{hint}");
        }

        // Her malzeme kendi tabakalarından kesilir
        var groups = request.Parts.Select((Part, Index) => (Part, Id: Index + 1))
            .GroupBy(p => p.Part.Material?.Trim() ?? "").ToList();
        var results = new List<CuttingResult>();
        foreach (var group in groups)
        {
            var best = BestPlan(group.Select(p => (p.Part, p.Id)).ToList(), 1000 / groups.Count);
            foreach (var strips in best.Sheets.OrderByDescending(s => s.Sum(b => b.Pieces.Sum(p => (long)p.En * p.Boy))))
                results.Add(Describe(strips, best, sheet, kerf, results.Count + 1, group.Key));
        }
        return results;

        // Varsayılan: bantlar uzun kenar boyunca gider, parçanın boyu banda paraleldir
        Plan BestPlan(List<(Part Part, int Id)> list, int budgetMs)
        {
            var along = Search(list, request, longSide, shortSide, kerf, longIsX, budgetMs);
            if (!request.AllowRotate) return along!;
            var across = Search(list, request, shortSide, longSide, kerf, !longIsX, budgetMs);
            if (along == null) return across!;
            return across != null && across.Score.CompareTo(along.Score) < 0 ? across : along;
        }
    }

    private static Plan? Search(List<(Part Part, int Id)> list, OptimizationRequest request,
        int length, int depth, int kerf, bool alongX, int budgetMs)
    {
        var parts = list.Select(p => (En: ToUnit(p.Part.Width), Boy: ToUnit(p.Part.Height), p.Part.Count, p.Id)).ToList();
        bool Straight(int i) => parts[i].En <= depth && parts[i].Boy <= length;
        bool Turned(int i) => request.AllowRotate && parts[i].En != parts[i].Boy
                              && parts[i].Boy <= depth && parts[i].En <= length;

        // turned[i]: i. satırdaki kaç parça döndürülecek
        var turned = new int[parts.Count];
        for (int i = 0; i < parts.Count; i++)
        {
            if (Straight(i)) continue;
            if (!Turned(i)) return null;
            turned[i] = parts[i].Count;
        }

        var best = Build(turned, 500);
        var free = Enumerable.Range(0, parts.Count).Where(i => Straight(i) && Turned(i)).ToList();
        if (free.Count == 0) return best;

        // Döndürme serbestse hangi parçanın döneceğini deneyerek ara
        var random = new Random(2024);
        var clock = Stopwatch.StartNew();
        var allTurned = (int[])turned.Clone();
        foreach (var i in free) allTurned[i] = parts[i].Count;
        foreach (var (start, deadline) in new[] { (turned, budgetMs), (allTurned, 2 * budgetMs) })
        {
            var state = start;
            var current = Build(state, 5);
            if (current.Score.CompareTo(best.Score) < 0) best = current;
            for (int step = 0; step < 1500 && clock.ElapsedMilliseconds < deadline; step++)
            {
                var next = (int[])state.Clone();
                for (int change = random.Next(1, 3); change > 0; change--)
                {
                    int i = free[random.Next(free.Count)];
                    next[i] = random.Next(3) switch { 0 => 0, 1 => parts[i].Count, _ => random.Next(parts[i].Count + 1) };
                }
                var candidate = Build(next, 5);
                if (candidate.Score.CompareTo(current.Score) > 0) continue;
                state = next;
                current = candidate;
                if (current.Score.CompareTo(best.Score) < 0) best = current;
            }
        }
        return best;

        Plan Build(int[] turn, int restarts)
        {
            var pieces = new List<Piece>();
            for (int i = 0; i < parts.Count; i++)
                for (int n = 0; n < parts[i].Count; n++)
                    pieces.Add(n < turn[i]
                        ? new Piece(parts[i].Id, parts[i].Boy, parts[i].En, true)
                        : new Piece(parts[i].Id, parts[i].En, parts[i].Boy, false));

            var plan = ToSheets(SameSizeStrips(pieces, length, kerf, restarts), restarts);
            if (!request.AllowTrim) return plan;
            var mixed = ToSheets(MixedStrips(pieces, length, kerf), restarts);
            return mixed.Score.CompareTo(plan.Score) < 0 ? mixed : plan;
        }

        Plan ToSheets(List<StripPlan> strips, int restarts)
        {
            var bySize = strips.GroupBy(s => s.Size).ToDictionary(g => g.Key, g => new Queue<StripPlan>(g));
            var sheets = LinePacker.Pack(strips.Select(s => s.Size).ToList(), depth, kerf, restarts)
                .Select(bin => bin.OrderByDescending(s => s).Select(s => bySize[s].Dequeue()).ToList()).ToList();
            return new Plan(sheets, length, depth, alongX);
        }
    }

    // Her bantta yalnızca aynı enli parçalar bulunur
    private static List<StripPlan> SameSizeStrips(List<Piece> pieces, int length, int kerf, int restarts)
    {
        var strips = new List<StripPlan>();
        foreach (var group in pieces.GroupBy(p => p.En).OrderByDescending(g => g.Key))
        {
            var byLength = group.GroupBy(p => p.Boy).ToDictionary(g => g.Key, g => new Queue<Piece>(g));
            strips.AddRange(LinePacker.Pack(group.Select(p => p.Boy).ToList(), length, kerf, restarts)
                .Select(bin => new StripPlan(group.Key,
                    bin.OrderByDescending(b => b).Select(b => byLength[b].Dequeue()).ToList())));
        }
        return strips;
    }

    // Bandın ucunda yer kalırsa daha dar parçalar da oraya konur
    private static List<StripPlan> MixedStrips(List<Piece> pieces, int length, int kerf)
    {
        var left = pieces.OrderByDescending(p => p.En).ThenByDescending(p => p.Boy).ToList();
        var strips = new List<StripPlan>();
        while (left.Count > 0)
        {
            var strip = new StripPlan(left[0].En, new() { left[0] });
            int room = length - left[0].Boy - kerf;
            left.RemoveAt(0);
            foreach (var en in left.Select(p => p.En).Distinct().ToList())
            {
                foreach (var boy in LinePacker.BestFill(left.Where(p => p.En == en).Select(p => p.Boy), room, kerf))
                {
                    int index = left.FindIndex(p => p.En == en && p.Boy == boy);
                    strip.Pieces.Add(left[index]);
                    left.RemoveAt(index);
                    room -= boy + kerf;
                }
            }
            strips.Add(strip);
        }
        return strips;
    }

    private static CuttingResult Describe(List<StripPlan> strips, Plan plan, StockSheet source, int kerf, int number, string material)
    {
        var result = new CuttingResult
        {
            Material = material == "" ? null : material,
            Sheet = new StockSheet { Id = number, Width = source.Width, Height = source.Height, KerfSize = source.KerfSize }
        };
        int length = plan.StripLength, depth = plan.SheetDepth;

        // u: bant boyunca, v: bantlara dik yön
        (double X, double Y, double W, double H) Box(int u, int v, int du, int dv) => plan.AlongX
            ? (u / Unit, v / Unit, du / Unit, dv / Unit)
            : (v / Unit, u / Unit, dv / Unit, du / Unit);

        int AddStep(string phase, string text, int strip, int measure, int u1, int v1, int u2, int v2)
        {
            var (x, y, w, h) = Box(u1, v1, u2 - u1, v2 - v1);
            bool horizontal = h == 0;
            result.Steps.Add(new CutStep
            {
                StepNumber = result.Steps.Count + 1, Description = text, Phase = phase, StripNumber = strip,
                Measure = measure / Unit, Axis = horizontal ? "y" : "x", CutValue = horizontal ? y : x,
                X1 = x, Y1 = y, X2 = x + w, Y2 = y + h
            });
            return result.Steps.Count;
        }

        void AddOffcut(int u, int v, int du, int dv)
        {
            if (du <= 0 || dv <= 0) return;
            var (x, y, w, h) = Box(u, v, du, dv);
            result.Offcuts.Add(new Offcut { X = x, Y = y, W = w, H = h });
        }

        result.Steps.Add(new CutStep { StepNumber = 1, Description = $"Tabaka {number}: ham plakayı tezgaha koy" + (material == "" ? "." : $" ({material}).") });

        // 1. aşama: bütün bantlar boydan boya
        int vPos = 0;
        var starts = new List<int>();
        for (int i = 0; i < strips.Count; i++)
        {
            int size = strips[i].Size, edge = vPos + size;
            starts.Add(vPos);
            int step = edge < depth
                ? AddStep("rip", $"Dayamayı {Text(size)} mm'ye ayarla, boydan boya kes: {i + 1}. bant ({Text(size)} mm) ayrıldı.",
                    i + 1, size, 0, edge, length, edge)
                : result.Steps.Count; // kalan levha zaten bu ölçüde, kesim gerekmez
            var (x, y, w, h) = Box(0, vPos, length, size);
            result.Strips.Add(new Strip { Number = i + 1, Size = size / Unit, X = x, Y = y, W = w, H = h, CutAtStep = step });
            vPos = edge + kerf;
        }
        AddOffcut(0, vPos, length, depth - vPos);

        // 2. aşama: her bant sırayla boylara kesilir
        for (int i = 0; i < strips.Count; i++)
        {
            int uPos = 0, size = strips[i].Size, v = starts[i];
            int separated = result.Strips[i].CutAtStep; // sıradaki parçayı bandın geri kalanından ayıran adım
            foreach (var piece in strips[i].Pieces)
            {
                int edge = uPos + piece.Boy;
                string name = $"{Text(piece.En)}x{Text(piece.Boy)}";
                bool trim = piece.En < size;
                if (edge < length) // değilse bandın son parçası önceki kesimle zaten ortaya çıktı
                    separated = AddStep("cross", $"{i + 1}. bandı {Text(piece.Boy)} mm'den enlemesine kes: "
                        + (trim ? $"{Text(size)}x{Text(piece.Boy)} ayrıldı, daraltılacak." : $"{name} parça hazır."),
                        i + 1, piece.Boy, edge, v, edge, v + size);
                int finished = separated;
                if (trim)
                {
                    finished = AddStep("trim", $"Ayrılan parçayı {Text(piece.En)} mm'ye daralt: {name} parça hazır.",
                        i + 1, piece.En, uPos, v + piece.En, edge, v + piece.En);
                    AddOffcut(uPos, v + piece.En + kerf, piece.Boy, size - piece.En - kerf);
                }

                var (x, y, w, h) = Box(uPos, v, piece.Boy, piece.En);
                result.Layout.Add(new PlacedPart
                {
                    PartId = piece.Id, StripNumber = i + 1, Rotated = piece.Rotated, FinishedAtStep = finished,
                    En = (piece.Rotated ? piece.Boy : piece.En) / Unit, Boy = (piece.Rotated ? piece.En : piece.Boy) / Unit,
                    X = x, Y = y, W = w, H = h
                });
                uPos = edge + kerf;
            }
            AddOffcut(uPos, v, length - uPos, size);
        }

        double used = result.Layout.Sum(p => p.W * p.H);
        result.WastePercent = Math.Round(100 * (1 - used / (source.Width * source.Height)), 1);
        return result;
    }

    private static int ToUnit(double mm) => (int)Math.Round(Math.Min(mm, 1_000_000) * Unit);
    private static string Text(int unit) => Mm(unit / Unit);
    private static string Mm(double mm) => mm.ToString("0.#", CultureInfo.InvariantCulture).Replace('.', ',');
}
