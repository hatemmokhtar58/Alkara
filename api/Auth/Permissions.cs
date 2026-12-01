namespace api.Auth
{
    /// <summary>Permission keys stored (comma separated) in User.Permissions.</summary>
    public static class Permissions
    {
        // One key per page, so an admin decides page by page what each employee sees.
        public const string Trips = "trips";                        // dashboard and trips log
        public const string Drivers = "drivers";
        public const string Customers = "customers";
        public const string Cars = "cars";
        public const string Expenses = "expenses";
        public const string Wallet = "wallet";                      // customers' wallet: balances and deposits
        public const string AccountStatement = "account-statement"; // a customer's account statement
        public const string Cashbox = "cashbox";
        public const string Statement = "statement";                // drivers' statement
        public const string Profit = "profit";
        public const string Earnings = "earnings";                  // drivers' earnings
        public const string Salaries = "salaries";
        // Removing an expense or a wallet deposit entered by mistake. Admins always can; they grant it to others.
        public const string Corrections = "corrections";
        // Deleting a driver, a customer or a car. Admins always can; they grant it to others.
        public const string Delete = "delete";

        /// <summary>The pages. Any of them lets the user read the driver, car and customer lists its pickers need.</summary>
        public static readonly string[] Pages =
        {
            Trips, Drivers, Customers, Cars, Expenses, Wallet, AccountStatement, Cashbox, Statement, Profit, Earnings, Salaries
        };

        public static readonly string[] All = Pages.Append(Corrections).Append(Delete).ToArray();

        // Before pages had their own keys, these two covered several pages each.
        public const string Fleet = "fleet";
        public const string Reports = "reports";

        public static readonly IReadOnlyDictionary<string, string[]> Groups = new Dictionary<string, string[]>
        {
            [Fleet] = new[] { Drivers, Customers, Cars },
            [Reports] = new[] { Cashbox, Statement, Profit, Earnings, Salaries },
        };

        public const string AdminRole = "Admin";
        public const string EmployeeRole = "Employee";

        public static readonly string[] Roles = { AdminRole, EmployeeRole };

        public static HashSet<string> Parse(string? permissions) =>
            (permissions ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(p => p.ToLowerInvariant())
                .ToHashSet();

        /// <summary>Keeps known keys only, in a stable order. An old group key becomes the pages it covered.</summary>
        public static string Normalize(IEnumerable<string>? permissions)
        {
            var requested = (permissions ?? Enumerable.Empty<string>())
                .Select(p => p.Trim().ToLowerInvariant())
                .SelectMany(p => Groups.TryGetValue(p, out var pages) ? pages : new[] { p })
                .ToHashSet();
            return string.Join(',', All.Where(requested.Contains));
        }
    }
}
