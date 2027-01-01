namespace TabakaKesim.Services;

/// <summary>
/// Belirli uzunluktaki parçaları, aralarında testere payı bırakarak en az sayıda çubuğa böler.
/// Hem boyları banda hem de bantları tabakaya dizmek için kullanılır. Ölçüler 0,1 mm birimindedir.
/// </summary>
public static class LinePacker
{
    private const int NodeLimit = 4000;

    /// <returns>Her çubuk için içindeki parça uzunlukları.</returns>
    public static List<List<int>> Pack(IReadOnlyList<int> lengths, int capacity, int kerf, int restarts)
    {
        if (lengths.Count == 0) return new();

        long total = lengths.Sum(l => (long)l + kerf);
        int lowerBound = (int)((total + capacity + kerf - 1) / (capacity + kerf));

        var sorted = lengths.OrderByDescending(l => l).ToList();
        var best = Better(FillOneByOne(sorted, capacity, kerf), BestFit(sorted, capacity, kerf));

        var random = new Random(12345);
        for (int i = 0; i < restarts && best.Count > lowerBound; i++)
        {
            // Sırayı biraz boz, yeniden dene
            var order = sorted.OrderByDescending(l => l * (0.6 + 0.8 * random.NextDouble())).ToList();
            best = Better(best, BestFit(order, capacity, kerf));
        }
        return best;
    }

    /// <summary>Verilen boşluğu en iyi dolduran parça takımını bulur.</summary>
    public static List<int> BestFill(IEnumerable<int> available, int capacity, int kerf)
    {
        var groups = available.Where(l => l <= capacity)
            .GroupBy(l => l).OrderByDescending(g => g.Key)
            .Select(g => (Length: g.Key, Count: g.Count())).ToArray();
        if (groups.Length == 0) return new();

        long room = (long)capacity + kerf;
        var remaining = new long[groups.Length + 1];
        for (int i = groups.Length - 1; i >= 0; i--)
            remaining[i] = remaining[i + 1] + (long)groups[i].Count * (groups[i].Length + kerf);

        long bestUsed = 0;
        int nodes = 0;
        var current = new int[groups.Length];
        var best = new int[groups.Length];

        void Search(int index, long used)
        {
            if (used > bestUsed)
            {
                bestUsed = used;
                current.CopyTo(best, 0);
            }
            if (index == groups.Length || bestUsed == room || nodes++ > NodeLimit) return;
            if (used + remaining[index] <= bestUsed) return;

            long size = groups[index].Length + kerf;
            for (int n = (int)Math.Min(groups[index].Count, (room - used) / size); n >= 0; n--)
            {
                current[index] = n;
                Search(index + 1, used + n * size);
            }
            current[index] = 0;
        }

        Search(0, 0);
        return groups.SelectMany((g, i) => Enumerable.Repeat(g.Length, best[i])).ToList();
    }

    private static List<List<int>> FillOneByOne(List<int> sorted, int capacity, int kerf)
    {
        var left = new List<int>(sorted);
        var bins = new List<List<int>>();
        while (left.Count > 0)
        {
            // En uzun parça mutlaka girer, kalan boşluk en iyi şekilde doldurulur
            var bin = new List<int> { left[0] };
            left.RemoveAt(0);
            foreach (var length in BestFill(left, capacity - bin[0] - kerf, kerf))
            {
                bin.Add(length);
                left.Remove(length);
            }
            bins.Add(bin);
        }
        return bins;
    }

    private static List<List<int>> BestFit(List<int> order, int capacity, int kerf)
    {
        var bins = new List<List<int>>();
        var room = new List<int>();
        foreach (var length in order)
        {
            int target = -1;
            for (int i = 0; i < bins.Count; i++)
                if (room[i] >= length && (target < 0 || room[i] < room[target])) target = i;
            if (target < 0)
            {
                bins.Add(new());
                room.Add(capacity);
                target = bins.Count - 1;
            }
            bins[target].Add(length);
            room[target] -= length + kerf;
        }
        return bins;
    }

    // Az çubuk daha iyidir; eşitse artığın tek yerde toplandığı dizilim seçilir
    private static List<List<int>> Better(List<List<int>> a, List<List<int>> b)
    {
        if (a.Count != b.Count) return a.Count < b.Count ? a : b;
        static double Density(List<List<int>> bins) => bins.Sum(x => Math.Pow(x.Sum(l => (double)l), 2));
        return Density(b) > Density(a) ? b : a;
    }
}
