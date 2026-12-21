package payments

// A tracked item's type, guessed from what the bank knows about a recurring
// payment, so adding it is one tap. Only a starting point: the add flow shows
// the guess and the person can change it before saving.

// Past this, something bought this rarely is replaced rather than restocked.
const wearsOutAfterDays = 120

func SuggestItemType(category string, avgIntervalDays *float64, amountVaries bool) string {
	interval := 30.0
	if avgIntervalDays != nil {
		interval = *avgIntervalDays
	}
	switch category {
	case "Groceries", "Dining", "Health", "Shopping":
		if interval >= wearsOutAfterDays {
			return "durable"
		}
		return "consumable"
	case "Subscriptions", "Entertainment":
		return "subscription"
	case "Debt & Loans", "Services", "Transfer":
		return "obligation"
	}
	// Bills, transport and everything else: a fixed amount on a
	// fixed cycle reads as a subscription, an amount that moves (utilities,
	// fuel) as a bill.
	if amountVaries {
		return "obligation"
	}
	return "subscription"
}
