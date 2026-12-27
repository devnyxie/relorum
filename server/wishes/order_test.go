package wishes

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func (f *fixture) order() string {
	f.t.Helper()
	list, err := f.svc.load(f.t.Context(), f.userID, uuid.NullUUID{})
	if err != nil {
		f.t.Fatal(err)
	}
	var names []string
	for _, w := range list {
		names = append(names, *w.Name)
	}
	return strings.Join(names, "")
}

func (f *fixture) wantOrder(want string) {
	f.t.Helper()
	if got := f.order(); got != want {
		f.t.Fatalf("order %s, want %s", got, want)
	}
}

func TestOrder(t *testing.T) {
	f := newFixture(t)
	id := map[string]string{}
	for _, name := range []string{"a", "b", "c", "d"} {
		id[name] = f.create(`{"name":"` + name + `","currency":"PLN"}`).ID.String()
	}
	f.wantOrder("abcd")
	id["e"] = f.create(`{"name":"e","currency":"PLN","top":true}`).ID.String()
	f.wantOrder("eabcd")

	move := func(name, body string, code int) {
		t.Helper()
		f.call(f.svc.MoveWish, http.MethodPut, id[name], body, code)
	}
	move("d", `{"before":"`+id["a"]+`"}`, http.StatusOK)
	f.wantOrder("edabc")
	move("e", `{"after":"`+id["c"]+`"}`, http.StatusOK)
	f.wantOrder("dabce")
	move("a", `{"after":"`+id["a"]+`"}`, http.StatusOK)
	f.wantOrder("dabce")

	move("a", `{}`, http.StatusBadRequest)
	move("a", `{"before":"`+id["b"]+`","after":"`+id["c"]+`"}`, http.StatusBadRequest)
	other := newFixture(t)
	theirs := other.create(`{"name":"x","currency":"PLN"}`).ID.String()
	move("a", `{"before":"`+theirs+`"}`, http.StatusNotFound)
	other.call(other.svc.MoveWish, http.MethodPut, id["a"], `{"before":"`+theirs+`"}`, http.StatusNotFound)

	// Undo puts it back where it was; reopening starts it at the bottom.
	f.call(f.svc.Decide, http.MethodPost, id["a"], `{"kind":"dropped"}`, http.StatusOK)
	move("a", `{"before":"`+id["d"]+`"}`, http.StatusConflict)
	f.call(f.svc.UndoDecision, http.MethodPost, id["a"], "", http.StatusOK)
	f.wantOrder("dabce")
	f.call(f.svc.Decide, http.MethodPost, id["a"], `{"kind":"dropped"}`, http.StatusOK)
	f.call(f.svc.Reopen, http.MethodDelete, id["a"], "", http.StatusOK)
	f.wantOrder("dbcea")
}
