package bank

import (
	"log"
	"slices"
	"strings"
)

// crossBorderASPSP is a bank Enable Banking lists only under the country
// that licenses it, though it serves customers across many others through
// that same ASPSP.
type crossBorderASPSP struct {
	Name   string
	Home   string
	Serves []string
}

var eeaCountries = []string{
	"AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS", "IE",
	"IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
}

// UK customers belong to Revolut Ltd, a separate ASPSP listed under GB.
var crossBorderASPSPs = []crossBorderASPSP{
	{Name: "Revolut", Home: "LT", Serves: eeaCountries},
}

// ASPSPsFor is a country's bank list as a customer there sees it: its own
// ASPSPs plus the cross-border banks that serve it. Those keep their home
// `country`, since that's the ASPSP Enable Banking authorizes against.
// Only entries Enable Banking actually lists are added - its sandbox, for
// one, has no Revolut.
func (c *EnableBankingClient) ASPSPsFor(country string) ([]ASPSP, error) {
	aspsps, err := c.ListASPSPs(country)
	if err != nil {
		return nil, err
	}
	homeLists := map[string][]ASPSP{}
	for _, bank := range crossBorderASPSPs {
		if bank.Home == country || !slices.Contains(bank.Serves, country) || containsASPSP(aspsps, bank.Name) {
			continue
		}
		home, fetched := homeLists[bank.Home]
		if !fetched {
			home, err = c.ListASPSPs(bank.Home)
			if err != nil {
				log.Printf("Error listing %s ASPSPs for cross-border banks: %v", bank.Home, err)
			}
			homeLists[bank.Home] = home
		}
		if i := slices.IndexFunc(home, func(a ASPSP) bool { return strings.EqualFold(a.Name, bank.Name) }); i >= 0 {
			aspsps = append(aspsps, home[i])
		}
	}
	return aspsps, nil
}

func containsASPSP(aspsps []ASPSP, name string) bool {
	return slices.ContainsFunc(aspsps, func(a ASPSP) bool { return strings.EqualFold(a.Name, name) })
}
