// Package moneyfmt holds tiny formatting/timezone helpers shared by
// server/expenses and server/savings - split out on its own rather than
// left in expenses (their original home) so savings doesn't have to import
// the much larger expenses package (which itself needs savings, for
// TotalSavingsReserve) just for these two symbols.
package moneyfmt

import (
	"strconv"
	"time"
)

// WarsawLocation anchors month-boundary math to the bank's local calendar
// (Erste Bank Polska) rather than the server's own timezone (likely UTC) -
// otherwise a transaction near midnight could land in the wrong month.
// Hardcoded for now (single bank, single country); revisit if a second
// ASPSP in another timezone is ever connected.
var WarsawLocation = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		return time.UTC
	}
	return loc
}()

func FormatAmount(f float64) string {
	return strconv.FormatFloat(f, 'f', 2, 64)
}
