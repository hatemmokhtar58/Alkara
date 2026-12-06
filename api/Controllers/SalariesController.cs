using api.Auth;
using api.Models;
using api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace api.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [RequirePermission(Permissions.Salaries)]
    public class SalariesController : ControllerBase
    {
        public const string DefaultCommissionKey = "Salaries.DefaultCommissionPercent";
        public const decimal FallbackCommissionPercent = 10;
        public const int MonthDays = 30;

        private readonly AppDbContext _context;
        private readonly IClock _clock;
        private readonly DriverEarnings _earnings;

        public SalariesController(AppDbContext context, IClock clock, DriverEarnings earnings)
        {
            _context = context;
            _clock = clock;
            _earnings = earnings;
        }

        public class SalaryUpdateRequest
        {
            public decimal? BaseSalary { get; set; }
            // Empty string or null clears the driver's own percentage (back to the default)
            public decimal? CommissionPercent { get; set; }
            public bool UseDefaultCommission { get; set; }
            public decimal Allowances { get; set; }
            public decimal Deductions { get; set; }
            // Days the driver is paid for this month, out of 30. Empty keeps the current value.
            public int? WorkDays { get; set; }
            public string? Notes { get; set; }
        }

        public class SettingsRequest
        {
            public decimal DefaultCommissionPercent { get; set; }
        }

        public class PayRequest
        {
            public int Year { get; set; }
            public int Month { get; set; }
            // Empty pays every driver not yet paid for the month
            public List<int>? DriverIds { get; set; }
        }

        public record SalaryRow(
            int DriverId, string DriverName, decimal BaseSalary, decimal TotalIncome, decimal TotalExpenses,
            decimal NetIncome, decimal CommissionPercent, bool UsesDefaultCommission, decimal Commission,
            decimal Allowances, decimal Deductions, decimal TotalSalary, int TripsCount,
            string? Notes, bool IsPaid, DateTime? PaidAt,
            int WorkDays, decimal BasePay, decimal CarriedIncome);

        // GET: api/Salaries?month=5&year=2026
        [HttpGet]
        public async Task<ActionResult<object>> GetSalaries([FromQuery] int? month, [FromQuery] int? year)
        {
            var now = _clock.Now;
            var targetMonth = month ?? now.Month;
            var targetYear = year ?? now.Year;
            if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
            {
                return BadRequest(new { message = "الشهر أو السنة غير صالحة." });
            }

            var rows = await CalculateAsync(targetYear, targetMonth);
            var defaultPercent = await GetDefaultCommissionAsync();

            return Ok(new
            {
                month = targetMonth,
                year = targetYear,
                defaultCommissionPercent = defaultPercent,
                canPay = MonthHasStarted(targetYear, targetMonth),
                drivers = rows,
                totals = new
                {
                    totalBaseSalary = rows.Sum(r => r.BasePay),
                    totalIncome = rows.Sum(r => r.TotalIncome),
                    totalExpenses = rows.Sum(r => r.TotalExpenses),
                    totalNetIncome = rows.Sum(r => r.NetIncome),
                    totalCommission = rows.Sum(r => r.Commission),
                    totalAllowances = rows.Sum(r => r.Allowances),
                    totalDeductions = rows.Sum(r => r.Deductions),
                    totalSalaries = rows.Sum(r => r.TotalSalary)
                }
            });
        }

        // PUT: api/Salaries/7?month=5&year=2026 - base salary and commission (from this month on, see SalaryRates),
        // allowances, deductions and days (this month)
        [RequirePermission(Permissions.SalariesEdit)]
        [HttpPut("{driverId:int}")]
        public async Task<IActionResult> UpdateDriverSalary(int driverId, [FromQuery] int month, [FromQuery] int year, SalaryUpdateRequest request)
        {
            var driver = await _context.Drivers.FindAsync(driverId);
            if (driver == null) return NotFound(new { message = "السائق غير موجود." });

            if (request.BaseSalary < 0 || request.Allowances < 0 || request.Deductions < 0)
                return BadRequest(new { message = "المبالغ لا يمكن أن تكون بالسالب." });
            if (request.CommissionPercent is < 0 or > 100)
                return BadRequest(new { message = "النسبة يجب أن تكون بين 0 و 100." });
            if (request.WorkDays is < 0 or > MonthDays)
                return BadRequest(new { message = "عدد الأيام يجب أن يكون بين 0 و 30." });
            if (month < 1 || month > 12 || year < 2000 || year > 2100)
                return BadRequest(new { message = "الشهر أو السنة غير صالحة." });

            var record = await GetOrCreateMonthAsync(driverId, year, month);
            if (record.IsPaid)
                return BadRequest(new { message = "راتب هذا الشهر تم صرفه ولا يمكن تعديله." });

            var rates = await _context.DriverSalaryRates.AsNoTracking().Where(r => r.DriverId == driverId).ToListAsync();
            var rate = SalaryRates.For(rates, year, month, driver.BaseSalary, driver.CommissionPercent);
            await SalaryRates.SetAsync(_context, driver, year, month,
                request.BaseSalary ?? rate.BaseSalary,
                request.UseDefaultCommission ? null : request.CommissionPercent ?? rate.CommissionPercent,
                _clock.Now);

            record.Allowances = request.Allowances;
            record.Deductions = request.Deductions;
            record.WorkDays = request.WorkDays ?? record.WorkDays;
            record.Notes = request.Notes;

            await _context.SaveChangesAsync();
            return NoContent();
        }

        // PUT: api/Salaries/settings
        [RequirePermission(Permissions.SalariesEdit)]
        [HttpPut("settings")]
        public async Task<IActionResult> UpdateSettings(SettingsRequest request)
        {
            if (request.DefaultCommissionPercent < 0 || request.DefaultCommissionPercent > 100)
                return BadRequest(new { message = "النسبة يجب أن تكون بين 0 و 100." });

            var setting = await _context.AppSettings.FindAsync(DefaultCommissionKey);
            if (setting == null)
            {
                setting = new AppSetting { Key = DefaultCommissionKey };
                _context.AppSettings.Add(setting);
            }
            setting.Value = request.DefaultCommissionPercent.ToString(System.Globalization.CultureInfo.InvariantCulture);
            await _context.SaveChangesAsync();
            return NoContent();
        }

        // POST: api/Salaries/pay - freezes the month's figures for the chosen drivers
        [RequirePermission(Permissions.SalariesPay)]
        [HttpPost("pay")]
        public async Task<IActionResult> Pay(PayRequest request)
        {
            if (request.Month < 1 || request.Month > 12 || request.Year < 2000 || request.Year > 2100)
                return BadRequest(new { message = "الشهر أو السنة غير صالحة." });
            // A salary may be paid before the month ends (a driver leaving early, travelling...).
            // Money received after the pay day then counts toward the next month, see CalculateAsync.
            if (!MonthHasStarted(request.Year, request.Month))
                return BadRequest(new { message = "لا يمكن صرف راتب شهر لم يبدأ بعد." });

            var rows = await CalculateAsync(request.Year, request.Month);
            var toPay = rows.Where(r => !r.IsPaid && (request.DriverIds == null || request.DriverIds.Count == 0 || request.DriverIds.Contains(r.DriverId))).ToList();
            var userId = CurrentUser.Get(HttpContext)?.Id;

            foreach (var row in toPay)
            {
                var record = await GetOrCreateMonthAsync(row.DriverId, request.Year, request.Month);
                record.BaseSalary = row.BaseSalary;
                record.TotalIncome = row.TotalIncome;
                record.TotalExpenses = row.TotalExpenses;
                record.CommissionPercent = row.CommissionPercent;
                record.Commission = row.Commission;
                record.TripsCount = row.TripsCount;
                record.Total = row.TotalSalary;
                record.IsPaid = true;
                record.PaidAt = _clock.Now;
                record.PaidByUserId = userId;
            }

            await _context.SaveChangesAsync();
            return Ok(new { paid = toPay.Count, total = toPay.Sum(r => r.TotalSalary) });
        }

        // POST: api/Salaries/7/unpay?month=5&year=2026 - admin reopens a paid salary
        [RequireAdmin]
        [HttpPost("{driverId:int}/unpay")]
        public async Task<IActionResult> Unpay(int driverId, [FromQuery] int month, [FromQuery] int year)
        {
            var record = await _context.DriverMonthlySalaries.FirstOrDefaultAsync(s => s.DriverId == driverId && s.Year == year && s.Month == month);
            if (record == null || !record.IsPaid) return BadRequest(new { message = "هذا الراتب غير مصروف." });

            // The next month may already include money carried over from this one.
            var next = new DateTime(year, month, 1).AddMonths(1);
            if (await _context.DriverMonthlySalaries.AnyAsync(s => s.DriverId == driverId && s.Year == next.Year && s.Month == next.Month && s.IsPaid))
                return BadRequest(new { message = "راتب الشهر التالي مصروف. افتحه أولاً ثم افتح هذا الشهر." });

            record.IsPaid = false;
            record.PaidAt = null;
            record.PaidByUserId = null;
            await _context.SaveChangesAsync();
            return NoContent();
        }

        private Task<List<SalaryRow>> CalculateAsync(int year, int month) => CalculateAsync(_context, _earnings, year, month);

        /// <summary>Every driver's salary for the month. Shared with the profit report, which passes the earnings it already loaded.</summary>
        public static async Task<List<SalaryRow>> CalculateAsync(AppDbContext context, DriverEarnings earningsService, int year, int month, EarningsResult? known = null)
        {
            var startDate = new DateTime(year, month, 1);
            var endDate = startDate.AddMonths(1);
            var defaultPercent = await GetDefaultCommissionAsync(context);

            var drivers = await context.Drivers.OrderBy(d => d.Id).ToListAsync();
            var records = await context.DriverMonthlySalaries
                .Where(s => s.Year == year && s.Month == month)
                .ToDictionaryAsync(s => s.DriverId);

            // Commission is earned on money actually received from customers this month, wherever the trip fell.
            var earnings = known ?? await earningsService.CalculateAsync();
            var collected = earnings.Allocations
                .Where(a => a.DriverId != null && a.CollectedAt >= startDate && a.CollectedAt < endDate)
                .GroupBy(a => a.DriverId!.Value)
                .ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));

            // If last month's salary was paid before that month ended, what came in after the pay day
            // was not in it, so it is carried into this month.
            var previous = startDate.AddMonths(-1);
            var paidEarly = (await context.DriverMonthlySalaries.AsNoTracking()
                    .Where(s => s.Year == previous.Year && s.Month == previous.Month && s.IsPaid && s.PaidAt != null && s.PaidAt < startDate)
                    .Select(s => new { s.DriverId, PaidAt = s.PaidAt!.Value })
                    .ToListAsync())
                .ToDictionary(s => s.DriverId, s => s.PaidAt);
            var carriedIncome = earnings.Allocations
                .Where(a => a.DriverId != null && paidEarly.TryGetValue(a.DriverId.Value, out var paidAt) && a.CollectedAt > paidAt && a.CollectedAt < startDate)
                .GroupBy(a => a.DriverId!.Value)
                .ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));
            var carriedFuel = (await context.Expenses.AsNoTracking()
                    .Where(e => e.DriverId != null && e.Category == "Fuel" && e.Date >= previous && e.Date < startDate)
                    .Select(e => new { DriverId = e.DriverId!.Value, e.Date, e.Amount })
                    .ToListAsync())
                .Where(e => paidEarly.TryGetValue(e.DriverId, out var paidAt) && e.Date > paidAt)
                .GroupBy(e => e.DriverId)
                .ToDictionary(g => g.Key, g => g.Sum(e => e.Amount));

            var tripCounts = await context.Trips
                .Where(t => t.Status == TripStatuses.Completed && t.EndTime >= startDate && t.EndTime < endDate)
                .GroupBy(t => t.DriverId)
                .Select(g => new { DriverId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.DriverId, x => x.Count);

            // Fuel paid for the driver's work comes off the income the commission is based on.
            var fuel = await context.Expenses
                .Where(e => e.DriverId != null && e.Category == "Fuel" && e.Date >= startDate && e.Date < endDate)
                .GroupBy(e => e.DriverId!.Value)
                .Select(g => new { DriverId = g.Key, Total = g.Sum(e => e.Amount) })
                .ToDictionaryAsync(x => x.DriverId, x => x.Total);

            var rates = (await context.DriverSalaryRates.AsNoTracking().ToListAsync()).ToLookup(r => r.DriverId);

            return drivers.Select(driver =>
            {
                records.TryGetValue(driver.Id, out var record);
                // The salary and commission in force in this month, not necessarily today's.
                var rate = SalaryRates.For(rates[driver.Id], year, month, driver.BaseSalary, driver.CommissionPercent);

                if (record is { IsPaid: true })
                {
                    return new SalaryRow(driver.Id, driver.Name, record.BaseSalary, record.TotalIncome, record.TotalExpenses,
                        record.TotalIncome - record.TotalExpenses, record.CommissionPercent, false, record.Commission,
                        record.Allowances, record.Deductions, record.Total, record.TripsCount, record.Notes, true, record.PaidAt,
                        record.WorkDays, BasePayFor(record.BaseSalary, record.WorkDays), 0);
                }

                var carried = carriedIncome.GetValueOrDefault(driver.Id);
                var totalIncome = collected.GetValueOrDefault(driver.Id) + carried;
                var totalExpenses = fuel.GetValueOrDefault(driver.Id) + carriedFuel.GetValueOrDefault(driver.Id);
                var netIncome = totalIncome - totalExpenses;
                var percent = rate.CommissionPercent ?? defaultPercent;
                var commission = CommissionOn(netIncome, percent);
                var allowances = record?.Allowances ?? 0;
                var deductions = record?.Deductions ?? 0;
                var workDays = record?.WorkDays ?? MonthDays;
                var basePay = BasePayFor(rate.BaseSalary, workDays);
                var total = basePay + commission + allowances - deductions;

                return new SalaryRow(driver.Id, driver.Name, rate.BaseSalary, totalIncome, totalExpenses, netIncome,
                    percent, rate.CommissionPercent == null, commission, allowances, deductions, total,
                    tripCounts.GetValueOrDefault(driver.Id), record?.Notes, false, null,
                    workDays, basePay, carried);
            }).ToList();
        }

        private async Task<DriverMonthlySalary> GetOrCreateMonthAsync(int driverId, int year, int month)
        {
            var record = await _context.DriverMonthlySalaries.FirstOrDefaultAsync(s => s.DriverId == driverId && s.Year == year && s.Month == month);
            if (record == null)
            {
                record = new DriverMonthlySalary { DriverId = driverId, Year = year, Month = month };
                _context.DriverMonthlySalaries.Add(record);
            }
            return record;
        }

        private bool MonthHasStarted(int year, int month) => _clock.Now >= new DateTime(year, month, 1);

        /// <summary>The share of the monthly base salary for the days worked; a month counts as 30 days. Whole riyals.</summary>
        public static decimal BasePayFor(decimal baseSalary, int workDays) =>
            Math.Round(baseSalary * Math.Clamp(workDays, 0, MonthDays) / MonthDays, 0, MidpointRounding.AwayFromZero);

        public static decimal CommissionOn(decimal netIncome, decimal percent) =>
            netIncome > 0 ? Math.Round(netIncome * percent / 100m, 0, MidpointRounding.AwayFromZero) : 0;

        private Task<decimal> GetDefaultCommissionAsync() => GetDefaultCommissionAsync(_context);

        public static async Task<decimal> GetDefaultCommissionAsync(AppDbContext context)
        {
            var setting = await context.AppSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == DefaultCommissionKey);
            return setting != null && decimal.TryParse(setting.Value, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var value)
                ? value
                : FallbackCommissionPercent;
        }
    }
}
