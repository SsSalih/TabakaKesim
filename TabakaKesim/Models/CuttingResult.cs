namespace TabakaKesim.Models;

public class CuttingResult
{
    public StockSheet Sheet { get; set; } = new();
    public string? Material { get; set; }
    public List<Strip> Strips { get; set; } = new();
    public List<PlacedPart> Layout { get; set; } = new();
    public List<Offcut> Offcuts { get; set; } = new();
    public List<CutStep> Steps { get; set; } = new();
    public double WastePercent { get; set; }
}

/// <summary>Tabakanın bir ucundan öbür ucuna kadar giden bant.</summary>
public class Strip
{
    public int Number { get; set; }
    public double Size { get; set; } // bandın eni
    public double X { get; set; }
    public double Y { get; set; }
    public double W { get; set; }
    public double H { get; set; }
    public int CutAtStep { get; set; }
}

public class PlacedPart
{
    public int PartId { get; set; }
    public double En { get; set; }
    public double Boy { get; set; }
    public bool Rotated { get; set; }
    public int StripNumber { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public double W { get; set; }
    public double H { get; set; }
    public int FinishedAtStep { get; set; }
}

/// <summary>Artan, yeniden kullanılabilecek parça.</summary>
public class Offcut
{
    public double X { get; set; }
    public double Y { get; set; }
    public double W { get; set; }
    public double H { get; set; }
}

public class CutStep
{
    public int StepNumber { get; set; }
    public string Description { get; set; } = "";
    public string Phase { get; set; } = "start"; // start, rip (en), cross (boy), trim (daraltma)
    public int? StripNumber { get; set; }
    public double Measure { get; set; } // dayamanın ayarlanacağı ölçü
    public string? Axis { get; set; } // çizgi yatay ise "y", dikey ise "x"
    public double CutValue { get; set; } // çizginin tabaka üzerindeki yeri

    // Bıçağın gittiği yol
    public double X1 { get; set; }
    public double Y1 { get; set; }
    public double X2 { get; set; }
    public double Y2 { get; set; }
}
