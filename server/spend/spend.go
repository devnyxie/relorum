// Package spend is how a payee or an item that follows a whole shop is
// costed per month: an average month of real spend, not one charge's price
// stretched over the gap between visits (shop visits are days apart, so that
// would overstate spend tenfold).
package spend

import "time"

// windowDays is long enough that one big shop or a quiet few weeks don't
// swing the figure.
const windowDays = 90

// WindowStart is the first day whose charges count.
func WindowStart(today time.Time) time.Time {
	return today.AddDate(0, 0, -windowDays)
}

// Monthly turns the sum of charges since WindowStart into an average month.
func Monthly(sumInWindow float64) float64 {
	return sumInWindow * 30 / windowDays
}
