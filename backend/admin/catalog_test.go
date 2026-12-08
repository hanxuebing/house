package main

import "testing"

func TestTranslationContract(t *testing.T) {
	source := "Take {0} {term:item.wood}"
	for _, value := range []string{"{term:item.wood} × {0}", "Prendre {0} {term:item.wood}"} {
		if !validTranslation(source, value) {
			t.Errorf("valid translation rejected: %q", value)
		}
	}
	for _, value := range []string{"", " {0} ", "<b>{0} {term:item.wood}</b>", "{1} {term:item.wood}", "{0} {term:item.fur}", "{0} {term:item.wood} {unknown}"} {
		if validTranslation(source, value) {
			t.Errorf("invalid translation accepted: %q", value)
		}
	}
}
