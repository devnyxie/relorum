package bench

import (
	"bufio"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/wallet"
)

// LoadFixture reads a recorded account history. Lines:
//
//	# comment
//	open,<balance before the first transaction>
//	income,<id>,monthly,<day>,<weekend rule>
//	bill,<id>,<interval days the user set, 0 none>,<1 if ended>
//	untracked,<bill id>            (it recurs, but the app never knew it)
//	<YYYY-MM-DD>,<signed amount>,<income:id | bill:id | labels | empty>
//
// labels join with +: transfer or cash (money moved, as the app reads its
// category), oneoff (the owner chose it), payee:<name>.
func LoadFixture(path string) (Scenario, error) {
	f, err := os.Open(path)
	if err != nil {
		return Scenario{}, err
	}
	defer f.Close()

	s := Scenario{Name: strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))}
	untracked := map[string]bool{}
	sc := bufio.NewScanner(f)
	for n := 1; sc.Scan(); n++ {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Split(line, ",")
		if fields[0] == "untracked" && len(fields) == 2 {
			untracked[fields[1]] = true
			continue
		}
		if err := s.parse(fields); err != nil {
			return Scenario{}, fmt.Errorf("%s:%d: %w", path, n, err)
		}
	}
	for i, t := range s.Txns {
		s.Txns[i].Untracked = untracked[t.Bill]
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
	t := Entry{Txn: flexible.Txn{Date: date, Amount: amount}}
	for _, label := range strings.Split(f[2], "+") {
		kind, id, _ := strings.Cut(label, ":")
		switch kind {
		case "income":
			t.Income = id
		case "bill":
			t.Bill = id
		case "oneoff":
			t.OneOff = true
		case "transfer":
			t.Move = wallet.Transfer
		case "cash":
			t.Move = wallet.Cash
		case "payee":
			t.Payee, t.Series = id, id
		case "":
		default:
			return fmt.Errorf("unknown label %q", label)
		}
	}
	s.Txns = append(s.Txns, t)
	return nil
}

// Fixtures are every recorded history in dir and below it: recordings of
// real accounts sit in its private folder.
func Fixtures(dir string) ([]Scenario, error) {
	var out []Scenario
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || filepath.Ext(p) != ".csv" {
			return err
		}
		s, err := LoadFixture(p)
		out = append(out, s)
		return err
	})
	// Recordings are private and never checked in: none is no fixtures.
	if errors.Is(err, fs.ErrNotExist) {
		return out, nil
	}
	return out, err
}
