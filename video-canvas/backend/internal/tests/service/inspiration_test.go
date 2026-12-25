package service_test

import (
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/service"
)

func TestInspirationReview(t *testing.T) {
	for _, sample := range []struct {
		action     string
		authorized bool
		slot       int
		valid      bool
	}{
		{"publish", false, 0, false}, {"publish", true, 0, true},
		{"feature", false, 4, false}, {"feature", false, 2, true},
		{"hide", false, 0, true}, {"unknown", false, 0, false},
	} {
		cmd := model.InspirationCommand{Action: sample.action, Authorized: sample.authorized, Slot: sample.slot, Keys: []string{"test"}}
		if (service.ValidateInspiration(&cmd) == nil) != sample.valid {
			t.Errorf("unexpected review result: %+v", sample)
		}
	}
}
