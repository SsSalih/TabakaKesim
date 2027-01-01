using Microsoft.AspNetCore.Mvc;
using TabakaKesim.Models;
using TabakaKesim.Services;

namespace TabakaKesim.Controllers;

[ApiController]
[Route("api/[controller]")]
public class OptimizationController : ControllerBase
{
    private readonly TabakaKesim.Data.AppDbContext _context;

    public OptimizationController(TabakaKesim.Data.AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("history")]
    public IActionResult GetHistory()
    {
        var history = _context.History
            .OrderByDescending(x => x.Date)
            .Select(x => new { x.Id, x.Date, x.Summary }) // Lightweight projection
            .ToList();
        return Ok(history);
    }

    [HttpGet("history/{id}")]
    public IActionResult GetHistoryItem(int id)
    {
        var item = _context.History.Find(id);
        if (item == null) return NotFound();
        return Ok(item);
    }

    [HttpDelete("history/{id}")]
    public IActionResult DeleteHistoryItem(int id)
    {
        var item = _context.History.Find(id);
        if (item == null) return NotFound();

        _context.History.Remove(item);
        _context.SaveChanges();
        return Ok();
    }

    [HttpPost("calculate")]
    public IActionResult Calculate([FromBody] OptimizationRequest request)
    {
        // Pass null to skip auto-saving
        return ProcessAndSave(request, null);
    }

    [HttpPost("save")]
    public IActionResult Save([FromBody] SaveRequest saveRequest)
    {
        if (string.IsNullOrWhiteSpace(saveRequest.Name))
            return BadRequest("Kayıt ismi zorunludur.");
            
        return ProcessAndSave(saveRequest.Request, saveRequest.Name);
    }

    private IActionResult ProcessAndSave(OptimizationRequest request, string? summaryTitle)
    {
        List<CuttingResult> result;
        try
        {
            result = new StripCuttingService().Optimize(request);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(ex.Message);
        }

        // Save to History (ONLY if summaryTitle is provided)
        if (!string.IsNullOrEmpty(summaryTitle))
        {
            try 
            {
                var jsonOptions = new System.Text.Json.JsonSerializerOptions 
                { 
                    PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase 
                };

                // Use summaryTitle exactly as provided
                var record = new TabakaKesim.Models.CalculationRecord
                {
                    Date = DateTime.Now,
                    Summary = summaryTitle,
                    InputJson = System.Text.Json.JsonSerializer.Serialize(request, jsonOptions),
                    ResultJson = System.Text.Json.JsonSerializer.Serialize(result, jsonOptions)
                };
                _context.History.Add(record);
                _context.SaveChanges();
            }
            catch(Exception ex)
            {
                Console.WriteLine($"History saving failed: {ex.Message}");
                return StatusCode(500, "Hesap yapıldı ama kayıt saklanamadı.");
            }
        }

        return Ok(result);
    }
}
