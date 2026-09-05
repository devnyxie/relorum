package merchants

// SeedMerchantPattern is one entry in merchantCategorySeed - the single,
// version-controlled source of truth for merchant categorization (see
// LoadMerchantPatterns in patterns.go). This is deliberately Go code, not
// a live-editable Postgres table - the data itself is small, changes
// rarely, and a bad pattern silently
// miscategorizes real money for every user, so it belongs behind a
// reviewed PR rather than a live admin write path. Add/edit a pattern here
// and open a PR; it's live for every user the moment the new binary is
// deployed - no separate sync step, no database involved.
//
// Grouped below by the Category each entry resolves to, purely for
// readability - LoadMerchantPatterns re-sorts by priority/length at load
// time regardless of source order, so this grouping has no effect on
// matching, only on where a human finds a given pattern.
//
// Entries use keyed fields so zero-value fields (CleanName, CreditDebit,
// WholeWord) can be omitted entirely rather than every row needing to spell
// out "" / false.
type SeedMerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   string // "" = none, falls back to a cleaned-up raw name
	Priority    int    // 0 = generic keyword, 5 = specific merchant, 10 = override/exception
	CreditDebit string // "" = either direction, else "CRDT" or "DBIT"
	WholeWord   bool   // true = only match Pattern as a whole word (see patterns.go);
	// use for short dictionary-word patterns prone to matching inside an
	// unrelated name (e.g. "PUB" inside "REPUBLIC"). Leave false (plain
	// substring) unless a pattern has actually caused a false-positive -
	// some patterns (e.g. "CAKE" catching "CHEESECAKE") intentionally rely
	// on substring matching and would lose coverage if flipped on.
	// Generic marks a pattern whose Category/CleanName is a known
	// placeholder for an opaque payment rail or a billing aggregator, not
	// a real merchant identification - the transaction's own
	// counterparty/description structurally cannot say more (see
	// docs/payment-categorization-limits.md). A transaction that matches
	// a Generic pattern still counts as "unresolved" for the per-user
	// recurring-pattern recognizer (docs/ideas/pattern-recognizer.md)
	// even though it already has a non-null category - e.g. a real rent
	// payment routed through Autopay lands on the generic "Autopay
	// (BLIK)" label here, and a real subscription billed via Google Play
	// lands on "Google Play" - both need a per-user override to ever show
	// their real name, no amount of pattern-matching can supply it.
	// Scoped narrowly, on purpose: only flip this for a pattern that's
	// been confirmed (against real synced data) to mask an otherwise-
	// resolvable recurring payment, not spread preemptively across every
	// pattern that merely feels "generic-ish".
	Generic bool
}

var merchantCategorySeed = []SeedMerchantPattern{
	// Groceries
	{Pattern: "ZABKA", Category: "Groceries", CleanName: "Żabka"},
	{Pattern: "BIEDRONKA", Category: "Groceries", CleanName: "Biedronka"},
	{Pattern: "CARREFOUR", Category: "Groceries", CleanName: "Carrefour"},
	{Pattern: "DELIKOMAT", Category: "Groceries", CleanName: "Vending machine (Delikomat)"},

	// Dining
	{Pattern: "RESTAURACJA", Category: "Dining"},
	{Pattern: "RESTAURANT", Category: "Dining"},
	{Pattern: "PIZZA", Category: "Dining"},
	{Pattern: "KEBAB", Category: "Dining"},
	{Pattern: "FOOD", Category: "Dining", Priority: 5},
	{Pattern: "CHEWIE", Category: "Dining", CleanName: "Chewie"}, // local bubble tea place
	{Pattern: "KUCHNIA", Category: "Dining"},
	{Pattern: "EXPRESS ORIENTAL", Category: "Dining", CleanName: "Express Oriental", Priority: 5},
	{Pattern: "UBER EATS", Category: "Dining", CleanName: "Uber Eats", Priority: 5},
	// Uber Meester (...) is Poland's Uber Eats name.
	{Pattern: "UBER MEESTER", Category: "Dining", CleanName: "Uber Eats", Priority: 5},
	{Pattern: "SOUVLAKI", Category: "Dining", Priority: 5},
	{Pattern: "COFFEE", Category: "Dining"},
	{Pattern: "TEA", Category: "Dining", WholeWord: true},
	{Pattern: "DRINK", Category: "Dining"},
	{Pattern: "BAR", Category: "Dining", WholeWord: true},
	{Pattern: "PUB", Category: "Dining", WholeWord: true},
	{Pattern: "CAFE", Category: "Dining"},
	{Pattern: "BAKE", Category: "Dining", CleanName: "Bakery"},
	{Pattern: "CAKE", Category: "Dining", CleanName: "Dining"},

	// Dining Chains
	// {Pattern: "MCDONALD'S", Category: "Dining", CleanName: "McDonald's", Priority: 5},
	// {Pattern: "BURGER KING", Category: "Dining", CleanName: "Burger King", Priority: 5},
	// {Pattern: "Popeyes", Category: "Dining", CleanName: "Popeyes", Priority: 5},
	// {Pattern: "Starbucks", Category: "Dining", CleanName: "Starbucks", Priority: 5},
	// {Pattern: "SUBWAY", Category: "Dining", CleanName: "Subway", Priority: 5},
	// {Pattern: "Pizza Hut", Category: "Dining", CleanName: "Pizza Hut", Priority: 5},
	// {Pattern: "DOMINOS PIZZA", Category: "Dining", CleanName: "Domino's Pizza", Priority: 5},

	// Wroclaw Specific Places
	// {Pattern: "13 Igiel", Category: "Dining", CleanName: "XIII Igieł Bar", Priority: 5},
	// {Pattern: "IZAKAYA WROCLAW", Category: "Dining", CleanName: "Izakaya Wrocław", Priority: 5},
	// {Pattern: "HINDUS FOOD", Category: "Dining", CleanName: "Hindus Food", Priority: 5},
	// Wroclaw's Vending Machine
	{Pattern: "AUTOMATY POL VENDING", Category: "Dining", CleanName: "Vending machine", Priority: 5},

	// Shopping
	// {Pattern: "ROSSMAN", Category: "Shopping", CleanName: "Rossman"},
	// {Pattern: "WITTCHEN", Category: "Shopping", CleanName: "Wittchen"},
	// {Pattern: "IKEA", Category: "Shopping", CleanName: "IKEA"},
	// "ME M02"/"ME M0x" is Media Expert's card-terminal descriptor
	// (store/terminal code varies by branch) - confirmed by looking up the
	// terminal code, not present as a spelled-out name anywhere in the
	// transaction data.
	{Pattern: "ME M0", Category: "Shopping", CleanName: "Media Expert", Priority: 5},
	// {Pattern: "PEPCO", Category: "Shopping", CleanName: "Pepco"},
	{Pattern: "BUTIK OPTYCZNY", Category: "Shopping", CleanName: "Butik Optyczny Aurum", Priority: 5},
	// {Pattern: "HALF PRICE", Category: "Shopping", CleanName: "Half Price"},
	{Pattern: "PPRO FINANCIAL", Category: "Shopping", CleanName: "PPRO Financial"},
	{Pattern: "KWIATOMAT", Category: "Shopping", CleanName: "Kwiatomat (flowers)"},
	// {Pattern: "TK MAXX", Category: "Shopping", CleanName: "TK Maxx", Priority: 5},
	// {Pattern: "PULL & BEAR", Category: "Shopping", CleanName: "Pull & Bear", Priority: 5},
	{Pattern: "LPP HOUSE", Category: "Shopping", CleanName: "House (LPP)", Priority: 5},
	// {Pattern: "HOMLA", Category: "Shopping", CleanName: "Homla"},
	// {Pattern: "ZARA", Category: "Shopping", CleanName: "Zara"},
	// {Pattern: "EMPIK", Category: "Shopping", CleanName: "Empik"},
	// {Pattern: "X-KOM", Category: "Shopping", CleanName: "x-kom"},
	// {Pattern: "MEDIA MARKT", Category: "Shopping", CleanName: "Media Markt", Priority: 5},
	{Pattern: "ALLEGRO", Category: "Shopping", CleanName: "Allegro"},
	{Pattern: "ALIEXPRESS", Category: "Shopping", CleanName: "AliExpress"},

	// Transport
	{Pattern: "UBER TRIP", Category: "Transport", CleanName: "Uber Taxi", Priority: 5},
	// "UBER *TRIP" (asterisk, extra spaces) is how it actually arrives on
	// card-rail (non-BLIK) Uber trips - doesn't match "UBER TRIP" above.
	{Pattern: "UBER *TRIP", Category: "Transport", CleanName: "Uber Taxi", Priority: 5},
	// Uber (general) - can be anything (trip or Eats), so deliberately left
	// Uncategorized rather than guessed, low priority so a more specific
	// Uber pattern above always wins first.
	{Pattern: "UBER", Category: "Uncategorized", CleanName: "Uber"},
	{Pattern: "JAKDOJADE", Category: "Transport", CleanName: "Jakdojade (transit)"},
	{Pattern: "LIME", Category: "Transport", CleanName: "Lime"},
	{Pattern: "URBANCARD", Category: "Transport", CleanName: "Wrocław public transit (Urbancard)", Priority: 5},
	{Pattern: "TVM", Category: "Transport", CleanName: "Ticket vending machine"},
	{Pattern: "KOLEJE DOLNOSASKIE", Category: "Transport", CleanName: "Koleje Dolnośląskie (train)", Priority: 5},

	// Bills & Subscriptions
	{Pattern: "DOLADOWANIA.PLAY.PL", Category: "Bills & Subscriptions", CleanName: "Play (mobile top-up)", Priority: 5},
	// P4 Sp. z o.o. is Play's (mobile network) legal entity name on BLIK top-ups.
	{Pattern: "P4 SP. Z O.O.", Category: "Bills & Subscriptions", CleanName: "Play (mobile top-up)", Priority: 5},
	{Pattern: "PAYPRO", Category: "Bills & Subscriptions", CleanName: "PayPro"},
	{Pattern: "WYNAJEM MIESZKANIA", Category: "Bills & Subscriptions", CleanName: "Rent", Priority: 5},
	{Pattern: "CLOUDFLARE", Category: "Bills & Subscriptions", CleanName: "Cloudflare"},

	// Entertainment
	{Pattern: "NETFLIX", Category: "Entertainment", CleanName: "Netflix"},
	{Pattern: "SPOTIFY", Category: "Entertainment", CleanName: "Spotify"},
	{Pattern: "STEAM", Category: "Entertainment", CleanName: "Steam"},
	{Pattern: "GAMING", Category: "Entertainment", CleanName: ""},
	// Aggregator, not a merchant - Google Play froßnts payment for many
	// unrelated apps/subscriptions at different price points. See Generic
	// field doc above and docs/payment-categorization-limits.md.
	{Pattern: "GOOGLE PLAY", Category: "Entertainment", CleanName: "Google Play", Generic: true},

	// Universal Entertainment Places
	{Pattern: "ZOO WROCLAW", Category: "Entertainment", CleanName: "Zoo Wrocław", Priority: 5},
	{Pattern: "ZOO WARSZAWA", Category: "Entertainment", CleanName: "Zoo Warszawa", Priority: 5},
	{Pattern: "ZOO Warsaw", Category: "Entertainment", CleanName: "Zoo Warsaw", Priority: 5},
	{Pattern: "ZOO KRAKOW", Category: "Entertainment", CleanName: "Zoo Kraków", Priority: 5},

	// Health
	// {Pattern: "MEDICOVER", Category: "Health", CleanName: ""},
	{Pattern: "APTEKA", Category: "Health"},
	{Pattern: "PHARMACY", Category: "Health"},
	// {Pattern: "SUPER-PHARM", Category: "Health", CleanName: "Super-Pharm", Priority: 5},
	{Pattern: "DOCTOR", Category: "Health"},
	{Pattern: "LEKARZ", Category: "Health"},

	// Services
	{Pattern: "ZECCER", Category: "Services", CleanName: "Zeccer (printing)"},
	{Pattern: "PRALNIA", Category: "Services", CleanName: "Laundry"},
	{Pattern: "DRUKARNIA", Category: "Services", CleanName: "Printing"},
	{Pattern: "PRINT", Category: "Services", CleanName: "Printing"},
	{Pattern: "FOTOGRAF", Category: "Services", CleanName: "Photography"},
	{Pattern: "PHOTOGRAPHY", Category: "Services", CleanName: "Photography"},

	// Income (salary, wynagrodzenie) - credit-side only
	{Pattern: "SALARY", Category: "Income", Priority: 5, CreditDebit: "CRDT"},
	{Pattern: "INCOME", Category: "Income", Priority: 5, CreditDebit: "CRDT"},
	{Pattern: "WYNAGRODZENIE", Category: "Income", Priority: 5, CreditDebit: "CRDT"},

	// Transfer, przelew
	{Pattern: "PRZELEW", Category: "Transfer", Priority: 5},
	{Pattern: "PRZELEW NA RACHUNEK W NASZYM BANKU", Category: "Transfer", Priority: 10},
	{Pattern: "PRZELEW NA TELEFON", Category: "Transfer", Priority: 10},
	{Pattern: "TRANSFER TO THE PHONE", Category: "Transfer", Priority: 10},
	{Pattern: "TRANSAKCJA EFX", Category: "Transfer", CleanName: "Currency exchange", Priority: 5},
	// Autopay Transfers (BLIK) - opaque rail, not a merchant. See Generic
	// field doc above and docs/payment-categorization-limits.md ("generic
	// Autopay bank-transfer channel").
	{Pattern: "AUTOPAY", Category: "Transfer", CleanName: "Autopay (BLIK)", Generic: true},

	// ATM cash withdrawal/deposit and card currency-conversion fees carry no
	// real merchant - counterparty_name is either blank or the ATM's street
	// address (e.g. "UL LEGNICKA 51-53"), so without an explicit pattern the
	// title fallback in Categorize() shows that street address or the raw
	// fee sentence (card number included) verbatim. These phrases are a
	// fixed part of Erste's remittance text regardless of which ATM/card,
	// so match on them directly. Priority 10: must win over nothing else
	// matching, but exists mainly to *set a clean name*, not to
	// second-guess a real merchant match.
	{Pattern: "WYPŁATA Z BANKOMATU", Category: "Transfer", CleanName: "ATM withdrawal", Priority: 10},
	{Pattern: "WPŁATA WE WPŁATOMACIE", Category: "Transfer", CleanName: "Cash deposit", Priority: 10},
	{Pattern: "PROWIZJA ZA PRZEWALUTOWANIE", Category: "Transfer", CleanName: "Currency conversion fee", Priority: 10},
}
