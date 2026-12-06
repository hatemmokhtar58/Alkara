namespace api.Auth
{
    /// <summary>Permission keys stored (comma separated) in User.Permissions.</summary>
    public static class Permissions
    {
        // One key per page, so an admin decides page by page what each employee sees.
        // A page key only opens the page; each thing done on it has its own key below.
        public const string Trips = "trips";                        // dashboard and trips log
        public const string Drivers = "drivers";
        public const string Customers = "customers";
        public const string Cars = "cars";
        public const string Expenses = "expenses";
        public const string Wallet = "wallet";                      // customers' wallet: balances and movements
        public const string AccountStatement = "account-statement"; // a customer's account statement
        public const string Cashbox = "cashbox";
        public const string Statement = "statement";                // drivers' statement
        public const string Profit = "profit";
        public const string Earnings = "earnings";                  // drivers' earnings
        public const string Salaries = "salaries";
        // What is done on a page, one key per button.
        public const string TripsCreate = "trips-create";
        public const string TripsDepart = "trips-depart";           // left the office
        public const string TripsStart = "trips-start";
        public const string TripsClose = "trips-close";             // settle and close
        public const string TripsCancel = "trips-cancel";
        public const string TripsEdit = "trips-edit";
        public const string DriversAdd = "drivers-add";
        public const string DriversEdit = "drivers-edit";
        public const string CustomersAdd = "customers-add";
        public const string CustomersEdit = "customers-edit";
        public const string CarsAdd = "cars-add";
        public const string CarsEdit = "cars-edit";
        public const string ExpensesAdd = "expenses-add";
        public const string WalletDeposit = "wallet-deposit";
        public const string SalariesEdit = "salaries-edit";         // a driver's salary and the commission
        public const string SalariesPay = "salaries-pay";

        // Removing an expense or a wallet deposit entered by mistake. Admins always can; they grant it to others.
        public const string Corrections = "corrections";
        // Deleting a driver, a customer or a car is for admins only, so it has no key.

        /// <summary>The pages. Any of them lets the user read the driver, car and customer lists its pickers need.</summary>
        public static readonly string[] Pages =
        {
            Trips, Drivers, Customers, Cars, Expenses, Wallet, AccountStatement, Cashbox, Statement, Profit, Earnings, Salaries
        };

        /// <summary>The things done on each page.</summary>
        public static readonly IReadOnlyDictionary<string, string[]> Actions = new Dictionary<string, string[]>
        {
            [Trips] = new[] { TripsCreate, TripsDepart, TripsStart, TripsClose, TripsCancel, TripsEdit },
            [Drivers] = new[] { DriversAdd, DriversEdit },
            [Customers] = new[] { CustomersAdd, CustomersEdit },
            [Cars] = new[] { CarsAdd, CarsEdit },
            [Expenses] = new[] { ExpensesAdd },
            [Wallet] = new[] { WalletDeposit },
            [Salaries] = new[] { SalariesEdit, SalariesPay },
        };

        public static readonly string[] All = Pages
            .SelectMany(page => Actions.TryGetValue(page, out var actions) ? actions.Prepend(page) : new[] { page })
            .Append(Corrections)
            .ToArray();

        /// <summary>The given keys plus every action of the pages among them: what a page key meant before actions had their own keys.</summary>
        public static IEnumerable<string> WithActions(IEnumerable<string> keys)
        {
            var list = keys.ToList();
            return list.Concat(list.SelectMany(key => Actions.TryGetValue(key, out var actions) ? actions : Array.Empty<string>()));
        }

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
