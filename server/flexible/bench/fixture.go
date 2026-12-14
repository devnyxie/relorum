package bench

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/devnyxie/relorum/flexible"
)

// LoadFixture reads a recorded account history. Lines:
//
//	# comment
//	open,<balance before the first transaction>
//	income,<id>,monthly,<day>,<weekend rule>
//	bill,<id>,<interval days the user set, 0 none>,<1 if ended>
//	<YYYY-MM-DD>,<signed amount>,<income:id | bill:id | empty>
func LoadFixture(path string) (Scenario, error) {
	f, err := os.Open(path)
	if err != nil {
		return Scenario{}, err
	}
	defer f.Close()

	s := Scenario{Name: strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))}
	sc := bufio.NewScanner(f)
	for n := 1; sc.Scan(); n++ {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if err := s.parse(strings.Split(line, ",")); err != nil {
			return Scenario{}, fmt.Errorf("%s:%d: %w", path, n, err)
		}
	}
	return s, sc.Err()
}

func (s *Scenario) parse(f []string) error {
	switch f[0] {
	case "open":
		v, err := strconv.ParseFloat(f[1], 64)
		s.Open = v
		return err
	case "income":
		if len(f) != 5 || f[2] != string(flexible.Monthly) {
			return fmt.Errorf("want income,<id>,monthly,<day>,<weekend rule>")
		}
		day, err := strconv.Atoi(f[3])
		s.Setup.Income = append(s.Setup.Income, flexible.Income{
			ID:       f[1],
			Schedule: flexible.Schedule{Kind: flexible.Monthly, Day: day, Weekend: flexible.WeekendRule(f[4])},
		})
		return err
	case "bill":
		if len(f) != 4 {
			return fmt.Errorf("want bill,<id>,<interval days>,<ended 0|1>")
		}
		interval, err := strconv.Atoi(f[2])
		b := flexible.BillSetup{ID: f[1], IntervalDays: interval}
		if f[3] == "1" {
			b.Out = &flexible.Out{}
		}
		s.Setup.Bills = append(s.Setup.Bills, b)
		return err
	}
	if len(f) != 3 {
		return fmt.Errorf("want date,amount,label")
	}
	date, err := time.Parse(time.DateOnly, f[0])
	if err != nil {
		return err
	}
	amount, err := strconv.ParseFloat(f[1], 64)
	if err != nil {
		return err
	}
	t := flexible.Txn{Date: date, Amount: amount}
	kind, id, _ := strings.Cut(f[2], ":")
	switch kind {
	case "income":
		t.Income = id
	case "bill":
		t.Bill = id
	case "":
	default:
		return fmt.Errorf("unknown label %q", f[2])
	}
	s.Txns = append(s.Txns, t)
	return nil
}

// Fixtures are every recorded history in dir.
func Fixtures(dir string) ([]Scenario, error) {
	paths, err := filepath.Glob(filepath.Join(dir, "*.csv"))
	if err != nil {
		return nil, err
	}
	var out []Scenario
	for _, p := range paths {
		s, err := LoadFixture(p)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, nil
}
