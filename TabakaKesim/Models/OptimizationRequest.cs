namespace TabakaKesim.Models;

public class OptimizationRequest
{
    public List<Part> Parts { get; set; } = new();
    public StockSheet Sheet { get; set; } = new();

    /// <summary>Malzemede desen yoksa en ile boy yer değiştirebilir.</summary>
    public bool AllowRotate { get; set; }

    /// <summary>Bandın artan ucundan daha dar parça da çıkarılabilir (bir ek kesim ister).</summary>
    public bool AllowTrim { get; set; }
}
