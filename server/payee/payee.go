// Package payee is how a rule recognises the payee of a transaction: a
// merchant, or the bank's name for one (a series fingerprint) when no
// merchant is known. Item rules and label rules both follow payees, and
// match them with these same fragments.
package payee

import "fmt"

// Of is rule r's payee being series ps's.
func Of(r, ps string) string {
	return fmt.Sprintf("(%[2]s.merchant_id = %[1]s.merchant_id OR %[2]s.fingerprint = %[1]s.payee_fingerprint)", r, ps)
}

// OnAccount is transaction t on rule r's account, or r on every account.
func OnAccount(r, t string) string {
	return fmt.Sprintf("(%[1]s.account_id IS NULL OR %[2]s.account_id = %[1]s.account_id)", r, t)
}

// InRange is transaction t within rule r's amount range, or r without one.
func InRange(r, t string) string {
	return fmt.Sprintf("(%[1]s.amount_min IS NULL OR abs(%[2]s.amount) BETWEEN %[1]s.amount_min AND %[1]s.amount_max)", r, t)
}
