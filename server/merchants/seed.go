package merchants

// SeedMerchantPattern is one entry in merchantCategorySeed - the single
// source of truth for merchant categorization (see LoadMerchantPatterns).
// Deliberately Go code, not a live-editable table: a bad pattern silently
// miscategorizes real money, so it goes through a reviewed PR instead.
// Grouped below by Category for readability only - LoadMerchantPatterns
// re-sorts by priority/length regardless of source order.
type SeedMerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   string // "" = none, falls back to a cleaned-up raw name
	Priority    int    // 0 = generic keyword, 5 = specific merchant, 10 = override/exception
	CreditDebit string // "" = either direction, else "CRDT" or "DBIT"
	// WholeWord: only match Pattern as a whole word - for short
	// dictionary-word patterns prone to matching inside an unrelated name
	// (e.g. "PUB" inside "REPUBLIC"). Leave false unless a pattern has
	// actually caused a false-positive.
	WholeWord bool
	// Generic marks a pattern whose Category/CleanName is a known
	// placeholder for an opaque payment rail or billing aggregator (e.g.
	// "Autopay (BLIK)", "Google Play") - the transaction can't say more.
	// Still counts as "unresolved" for the recurring-pattern recognizer
	// even though it has a non-null category. Only flip this for a
	// pattern confirmed (against real data) to mask a resolvable
	// recurring payment, not preemptively.
	Generic bool
	// CategoryWord marks a pattern that identifies a *kind* of merchant
	// (a dictionary word or its translation - "pharmacy", "laundry",
	// "restaurant"), not one specific payee - many unrelated real
	// businesses can match the same pattern. Categorize()'s category is
	// still correct, but the pattern itself must never stand in for a
	// recurring-payment identity (see Fingerprint): confirmed against
	// real data, "APTEKA" (any of several different pharmacies) merged
	// nine unrelated visits into one fake "recurring payment" before this
	// existed. Leave false for a pattern that names one real business,
	// even a chain (its CleanName is that business' name, not a
	// translated category label).
	CategoryWord bool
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

	// Dining chains (McDonald's, Burger King, Popeyes, Subway, Pizza Hut,
	// Domino's) and the Wroclaw one-off spots below are deliberately not
	// seeded here at all - confirmed (server/fsq) that the FSQ Places
	// fallback already resolves every one of them correctly on its own, so
	// a hand-maintained entry would be pure duplication of data FSQ
	// already has. Hindus Food's own fragmentation (same restaurant,
	// different gateway-mangled descriptors) is a merchant-identity
	// problem, not a categorization one - solved via merchant_id grouping
	// (see fsq.Service.CategorizeWithFallback,
	// payments.GetOrCreateMerchantByFSQPlace), not a pattern.
	// Wroclaw's Vending Machine
	{Pattern: "AUTOMATY POL VENDING", Category: "Dining", CleanName: "Vending machine", Priority: 5},
	// "Sbx" is Starbucks' own internal store-descriptor abbreviation on the
	// card terminal (confirmed real case: "PL SBX WROCLAW MAGNOLI") - not a
	// spelled-out name FSQ Places' text-similarity matching can ever derive
	// "Starbucks" from, same situation as Media Expert's "ME M0" below, so
	// unlike the other dining chains above it needs its own pattern.
	// WholeWord since "SBX" is short enough to risk matching inside an
	// unrelated token.
	{Pattern: "SBX", Category: "Dining", CleanName: "Starbucks", Priority: 5, WholeWord: true},

	// Shopping - Rossman, Wittchen, IKEA, Pepco, Half Price, TK Maxx, Pull
	// & Bear, Homla, Zara, Empik, x-kom, Media Markt are deliberately not
	// seeded here either, same reasoning as the dining chains above: FSQ
	// Places already resolves all of them correctly.
	// "ME M02"/"ME M0x" is Media Expert's card-terminal descriptor
	// (store/terminal code varies by branch) - confirmed by looking up the
	// terminal code, not present as a spelled-out name anywhere in the
	// transaction data, so it's kept: FSQ has nothing to extract a name
	// from here.
	{Pattern: "ME M0", Category: "Shopping", CleanName: "Media Expert", Priority: 5},
	{Pattern: "BUTIK OPTYCZNY", Category: "Shopping", CleanName: "Butik Optyczny Aurum", Priority: 5},
	{Pattern: "PPRO FINANCIAL", Category: "Shopping", CleanName: "PPRO Financial"},
	{Pattern: "KWIATOMAT", Category: "Shopping", CleanName: "Kwiatomat (flowers)"},
	{Pattern: "LPP HOUSE", Category: "Shopping", CleanName: "House (LPP)", Priority: 5},
	{Pattern: "ALLEGRO", Category: "Shopping", CleanName: "Allegro"},
	{Pattern: "ALIEXPRESS", Category: "Shopping", CleanName: "AliExpress"},
	// OLX (classifieds marketplace) has no physical storefront - confirmed
	// zero rows in fsq_places for it, so unlike the chains excluded above,
	// FSQ structurally can never resolve it. Same reasoning as Allegro/
	// AliExpress just above.
	{Pattern: "OLX", Category: "Shopping", CleanName: "OLX", WholeWord: true},

	// Transport
	{Pattern: "UBER TRIP", Category: "Transport", CleanName: "Uber Taxi", Priority: 5},
	// "UBER *TRIP" (asterisk, extra spaces) is how it actually arrives on
	// card-rail (non-BLIK) Uber trips - doesn't match "UBER TRIP" above.
	{Pattern: "UBER *TRIP", Category: "Transport", CleanName: "Uber Taxi", Priority: 5},
	// Uber (general) - can be anything (trip or Eats), so deliberately left
	// Uncategorized rather than guessed, low priority so a more specific
	// Uber pattern above always wins first. CategoryWord: this specific
	// ambiguity is exactly why its own charges can't share one recurring
	// identity either.
	{Pattern: "UBER", Category: "Uncategorized", CleanName: "Uber", CategoryWord: true},
	{Pattern: "JAKDOJADE", Category: "Transport", CleanName: "Jakdojade (transit)"},
	{Pattern: "LIME", Category: "Transport", CleanName: "Lime"},
	{Pattern: "URBANCARD", Category: "Transport", CleanName: "Wrocław public transit (Urbancard)", Priority: 5},
	{Pattern: "TVM", Category: "Transport", CleanName: "Ticket vending machine"},
	{Pattern: "KOLEJE DOLNOSASKIE", Category: "Transport", CleanName: "Koleje Dolnośląskie (train)", Priority: 5},

	// Bills & Subscriptions
	{Pattern: "DOLADOWANIA.PLAY.PL", Category: "Bills & Subscriptions", CleanName: "Play top-up (mobile)", Priority: 5},
	// P4 Sp. z o.o. is Play's legal entity name on the recurring home
	// ethernet/internet bill - a different Play product from the mobile
	// top-up above, confirmed against the real account this pattern matches.
	{Pattern: "P4 SP. Z O.O.", Category: "Bills & Subscriptions", CleanName: "Play internet (ethernet)", Priority: 5},
	{Pattern: "PAYPRO", Category: "Bills & Subscriptions", CleanName: "PayPro"},
	{Pattern: "WYNAJEM MIESZKANIA", Category: "Bills & Subscriptions", CleanName: "Rent", Priority: 5},
	{Pattern: "CLOUDFLARE", Category: "Bills & Subscriptions", CleanName: "Cloudflare"},
	// Tauron (Polish electricity utility) - confirmed real case: a card
	// payment at a Katowice branch office resolved via the FSQ Places
	// fallback to "Business and Professional Services", which this app maps
	// to Services - wrong, and specific to how Foursquare categorizes any
	// company's office/customer-service point, not just Tauron's. A named
	// pattern here is the same fix already applied to Play above (P4 SP. Z
	// O.O.), and skips the FSQ fallback entirely for future Tauron
	// transactions (see fsq.CategorizeWithFallback's
	// HasSpecificMerchantPattern gate).
	{Pattern: "TAURON", Category: "Bills & Subscriptions", CleanName: "Tauron (electricity)", Priority: 5},

	// UNCONFIRMED, unlike every pattern above: no real transaction from any
	// of these has actually been seen in synced data yet (checked - zero
	// matches across all current bank_transactions). Added proactively for
	// the same "office resolves to FSQ Services" failure mode as Tauron,
	// on the user's explicit call to accept that tradeoff. Short/common
	// tokens (PGE, ENEA, UPC, PZU, INEA) are WholeWord-guarded - "PGE" alone
	// would otherwise match inside "Example Employer POLSKA", a real payer in this
	// account's data. Legal-entity names used where the consumer brand name
	// (e.g. "Plus") would be too collision-prone to seed blind. Verify the
	// exact CleanName/pattern against the real transaction text the first
	// time one of these actually appears, same as Tauron was confirmed.
	{Pattern: "PGE", Category: "Bills & Subscriptions", CleanName: "PGE (electricity)", Priority: 5, WholeWord: true},
	{Pattern: "ENERGA", Category: "Bills & Subscriptions", CleanName: "Energa (electricity)", Priority: 5},
	{Pattern: "ENEA", Category: "Bills & Subscriptions", CleanName: "Enea (electricity)", Priority: 5, WholeWord: true},
	{Pattern: "PGNIG", Category: "Bills & Subscriptions", CleanName: "PGNiG (gas)", Priority: 5},
	{Pattern: "ORANGE POLSKA", Category: "Bills & Subscriptions", CleanName: "Orange (mobile/internet)", Priority: 5},
	{Pattern: "T-MOBILE", Category: "Bills & Subscriptions", CleanName: "T-Mobile (mobile)", Priority: 5},
	// Polkomtel is Plus mobile's legal entity name on a bank statement -
	// the "Plus" brand itself is too common a word to seed safely.
	{Pattern: "POLKOMTEL", Category: "Bills & Subscriptions", CleanName: "Plus (mobile)", Priority: 5},
	{Pattern: "VECTRA", Category: "Bills & Subscriptions", CleanName: "Vectra (internet/cable)", Priority: 5},
	{Pattern: "UPC POLSKA", Category: "Bills & Subscriptions", CleanName: "UPC (internet/cable)", Priority: 5},
	{Pattern: "NETIA", Category: "Bills & Subscriptions", CleanName: "Netia (internet/phone)", Priority: 5},
	{Pattern: "MULTIMEDIA POLSKA", Category: "Bills & Subscriptions", CleanName: "Multimedia Polska (internet/cable)", Priority: 5},
	{Pattern: "INEA", Category: "Bills & Subscriptions", CleanName: "Inea (internet)", Priority: 5, WholeWord: true},
	{Pattern: "PZU", Category: "Bills & Subscriptions", CleanName: "PZU (insurance)", Priority: 5, WholeWord: true},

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

	// Health - APTEKA/PHARMACY/DOCTOR/LEKARZ are dictionary words matching
	// many unrelated pharmacies/clinics, not one payee; CategoryWord: true
	// (see field doc) so a specific pharmacy chain's own CleanName never
	// wrongly looks identical. Medicover and Super-Pharm aren't seeded
	// either (same reasoning as the Shopping chains above) - FSQ Places
	// already resolves both correctly.
	{Pattern: "APTEKA", Category: "Health", CategoryWord: true},
	{Pattern: "PHARMACY", Category: "Health", CategoryWord: true},
	{Pattern: "DOCTOR", Category: "Health", CategoryWord: true},
	{Pattern: "LEKARZ", Category: "Health", CategoryWord: true},

	// Services - ZECCER is one specific named business; the rest are
	// dictionary words (Polish or English) matching many unrelated
	// laundries/print shops/photographers, so CategoryWord: true (see
	// field doc) even though each has a human-readable CleanName.
	{Pattern: "ZECCER", Category: "Services", CleanName: "Zeccer (printing)"},
	{Pattern: "PRALNIA", Category: "Services", CleanName: "Laundry", CategoryWord: true},
	{Pattern: "DRUKARNIA", Category: "Services", CleanName: "Printing", CategoryWord: true},
	{Pattern: "PRINT", Category: "Services", CleanName: "Printing", CategoryWord: true},
	{Pattern: "FOTOGRAF", Category: "Services", CleanName: "Photography", CategoryWord: true},
	{Pattern: "PHOTOGRAPHY", Category: "Services", CleanName: "Photography", CategoryWord: true},

	// Income (salary, wynagrodzenie) - credit-side only
	{Pattern: "SALARY", Category: "Income", Priority: 5, CreditDebit: "CRDT"},
	{Pattern: "INCOME", Category: "Income", Priority: 5, CreditDebit: "CRDT"},
	{Pattern: "WYNAGRODZENIE", Category: "Income", Priority: 5, CreditDebit: "CRDT"},

	// Loan/installment repayments - a fixed recurring obligation, not
	// discretionary spend, so it gets its own category instead of folding
	// into the "Other" catch-all below. Priority 10: must win over the
	// generic bare "PRZELEW" match, since the remittance text for one of
	// these is itself a PRZELEW under the hood.
	{Pattern: "SPŁATY RATY", Category: "Debt & Loans", CleanName: "Loan installment", Priority: 10},

	// Transfer - a real transfer to a person or account, not an
	// unidentified purchase (see "Other" below for that). Real money, not
	// "doesn't count": see server/expenses/expenses.go's
	// notInternalTransferSQL, which excludes only a real internal move
	// between the user's own tracked accounts, matched structurally by
	// IBAN - everything else here is real spend/income for the recipient.
	{Pattern: "PRZELEW", Category: "Transfer", Priority: 5},
	{Pattern: "PRZELEW NA RACHUNEK W NASZYM BANKU", Category: "Transfer", Priority: 10},
	{Pattern: "PRZELEW NA TELEFON", Category: "Transfer", Priority: 10},
	{Pattern: "TRANSFER TO THE PHONE", Category: "Transfer", Priority: 10},

	// Other - genuinely unidentified spend, or a mechanism (a fee, cash
	// handling) rather than a purchase or a transfer.
	{Pattern: "TRANSAKCJA EFX", Category: "Other", CleanName: "Currency exchange", Priority: 5},
	// Autopay Transfers (BLIK) - opaque rail, not a merchant. See Generic
	// field doc above and docs/payment-categorization-limits.md ("generic
	// Autopay bank-transfer channel").
	{Pattern: "AUTOPAY", Category: "Other", CleanName: "Autopay (BLIK)", Generic: true},

	// ATM cash withdrawal/deposit and card currency-conversion fees carry no
	// real merchant - counterparty_name is either blank or the ATM's street
	// address (e.g. "UL LEGNICKA 51-53"), so without an explicit pattern the
	// title fallback in Categorize() shows that street address or the raw
	// fee sentence (card number included) verbatim. These phrases are a
	// fixed part of Erste's remittance text regardless of which ATM/card,
	// so match on them directly. Priority 10: must win over nothing else
	// matching, but exists mainly to *set a clean name*, not to
	// second-guess a real merchant match.
	{Pattern: "WYPŁATA Z BANKOMATU", Category: "Other", CleanName: "ATM withdrawal", Priority: 10},
	{Pattern: "WPŁATA WE WPŁATOMACIE", Category: "Other", CleanName: "Cash deposit", Priority: 10},
	{Pattern: "PROWIZJA ZA PRZEWALUTOWANIE", Category: "Other", CleanName: "Currency conversion fee", Priority: 10},
}
