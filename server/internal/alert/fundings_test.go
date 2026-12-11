package alert

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestStuckFundingsAndASkippedFeeBecomeOneNotice(t *testing.T) {
	pool := freshPool(t)
	mail := &heldMail{}
	notices := NewNotices(pool, mail)
	sent := time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)
	stuck := []StuckFunding{{Wallet: holder, Purpose: "settlement", SourceChain: "base", Adapter: "RELAY",
		SourceTxHash: "0x5f2d1c4b3a29180716253443526170809f8e7d6c5b4a39281706f5e4d3c2b1a0", SubmittedAt: sent}}
	if err := notices.Fundings(context.Background(), stuck, 2); err != nil {
		t.Fatal(err)
	}
	if len(mail.sent) != 1 || mail.sent[0].Subject != "Seametry: 1 funding not seen arriving, 2 quotes skipped the integrator fee" {
		t.Fatalf("mailed %+v", mail.sent)
	}
	for _, line := range []string{"settlement from base via RELAY  wallet FFyr…N5DM", "https://basescan.org/tx/0x5f2d", "DELORA_INTEGRATOR"} {
		if !strings.Contains(mail.sent[0].Body, line) {
			t.Errorf("body lacks %q:\n%s", line, mail.sent[0].Body)
		}
	}
	var kind string
	if err := pool.QueryRow(context.Background(), "SELECT kind FROM alert.notices").Scan(&kind); err != nil || kind != "fundings" {
		t.Fatalf("kept kind %q (%v)", kind, err)
	}
	if err := notices.Fundings(context.Background(), nil, 0); err != nil || len(mail.sent) != 1 {
		t.Fatalf("an empty pass mailed or failed: %d sent, %v", len(mail.sent), err)
	}
}
