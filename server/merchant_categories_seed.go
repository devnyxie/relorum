package main

// SeedMerchantPattern is one entry in merchantCategorySeed - the single,
// version-controlled source of truth for merchant categorization (see
// loadMerchantPatterns in categorize.go). This replaced a live-editable
// Postgres table (originally seeded by
// server/db/migrations/00007_merchant_categorization.sql, now dropped) -
// the data itself is small, changes rarely, and a bad pattern silently
// miscategorizes real money for every user, so it belongs behind a
// reviewed PR rather than a live admin write path. Add/edit a pattern here
// and open a PR; it's live for every user the moment the new binary is
// deployed - no separate sync step, no database involved.
type SeedMerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   string // "" = none, falls back to a cleaned-up raw name
	Priority    int    // 0 = generic keyword, 5 = specific merchant, 10 = override/exception
	CreditDebit string // "" = either direction, else "CRDT" or "DBIT"
}

var merchantCategorySeed = []SeedMerchantPattern{
	{"ZABKA", "Groceries", "Żabka", 0, ""},
	{"ROSSMAN", "Shopping", "Rossman", 0, ""},
	{"NETFLIX", "Entertainment", "Netflix", 0, ""},
	{"WITTCHEN", "Shopping", "Wittchen", 0, ""},
	{"STEAM", "Entertainment", "Steam", 0, ""},
	{"BIEDRONKA", "Groceries", "Biedronka", 0, ""},
	{"UBER TRIP", "Transport", "Uber Taxi", 5, ""},
	{"UBER EATS", "Dining", "Uber Eats", 5, ""},
	// Uber Meester (...) is Poland's Uber Eats name.
	{"UBER MEESTER", "Dining", "Uber Eats", 5, ""},
	// Uber (general) - can be anything, so low priority.
	{"UBER", "Uncategorized", "Uber", 0, ""},
	{"IKEA", "Shopping", "IKEA", 0, ""},
	{"PEPCO", "Shopping", "Pepco", 0, ""},
	{"BUTIK OPTYCZNY", "Shopping", "Butik Optyczny Aurum", 5, ""},
	// Dining
	{"RESTAURACJA", "Dining", "", 0, ""},
	{"PIZZA", "Dining", "", 0, ""},
	{"KEBAB", "Dining", "", 0, ""},
	{"FOOD", "Dining", "", 5, ""},
	{"CHEWIE", "Dining", "Chewie", 0, ""}, // local bubble tea place
	{"KUCHNIA", "Dining", "", 0, ""},
	{"EXPRESS ORIENTAL", "Dining", "Express Oriental", 5, ""},
	{"DOLADOWANIA.PLAY.PL", "Bills & Subscriptions", "Play (mobile top-up)", 5, ""},
	{"PAYPRO", "Bills & Subscriptions", "PayPro", 0, ""},
	// Salary, income, wynagrodzenie
	{"SALARY", "Income", "", 5, "CRDT"},
	{"INCOME", "Income", "", 5, "CRDT"},
	{"WYNAGRODZENIE", "Income", "", 5, "CRDT"},
	// Transfer, przelew
	{"PRZELEW NA RACHUNEK W NASZYM BANKU", "Transfer", "", 10, ""},
	{"PRZELEW NA TELEFON", "Transfer", "", 10, ""},
	{"TRANSFER TO THE PHONE", "Transfer", "", 10, ""},

	{"GLOBAL GAMING", "Entertainment", "Global Gaming Service", 0, ""},
	{"TRANSAKCJA EFX", "Transfer", "Currency exchange", 5, ""},
	{"ZECCER", "Services", "Zeccer (printing)", 0, ""},
	{"HALF PRICE", "Shopping", "Half Price", 0, ""},
	{"CARREFOUR", "Groceries", "Carrefour", 0, ""},
	{"WYNAJEM MIESZKANIA", "Bills & Subscriptions", "Rent", 5, ""},
	{"PPRO FINANCIAL", "Shopping", "PPRO Financial", 0, ""},
	// apteka, pharmacy
	{"APTEKA", "Health", "", 0, ""},
	{"PHARMACY", "Health", "", 0, ""},
}
