namespace TabakaKesim.Models;

public class Part // istenilen parçalar
{
    public int Id { get; set; }
    public double Width { get; set; }  // en: bant genişliği, ilk kesilen ölçü
    public double Height { get; set; } // boy: bant boyunca kesilen ölçü
    public int Count { get; set; } = 1; // adet
    public string? Material { get; set; } // farklı malzemeler ayrı tabakalardan kesilir
}
