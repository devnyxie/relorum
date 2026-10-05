// Package moneyfmt holds tiny formatting/timezone helpers shared by
// server/expenses and server/savings - split out on its own rather than
// left in expenses (their original home) so savings doesn't have to import
// the much larger expenses package (which itself needs savings, for
// TotalSavingsReserve) just for these two symbols.
package moneyfmt

import (
	"strconv"
)

func FormatAmount(f float64) string {
	return strconv.FormatFloat(f, 'f', 2, 64)
}
