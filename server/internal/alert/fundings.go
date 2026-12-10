package alert

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// StuckFunding is a Fund step funding sent from another chain and not seen
// arriving in the Solana wallet past the reconciler's threshold.
type StuckFunding struct {
	Wallet, Purpose, SourceChain, Adapter, SourceTxHash string
	SubmittedAt                                         time.Time
}

// explorers link a source chain's transaction, keyed as the web registry
// names the chain. A chain not listed gets the bare hash.
var explorers = map[string]string{
	"base":     "https://basescan.org/tx/",
	"ethereum": "https://etherscan.io/tx/",
	"arbitrum": "https://arbiscan.io/tx/",
	"optimism": "https://optimistic.etherscan.io/tx/",
	"polygon":  "https://polygonscan.com/tx/",
}

func plural(n int64, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

// Fundings keeps one notice for a reconciler pass that found stuck fundings
// or quotes whose integrator fee Delora skipped, and mails it. A pass with
// neither writes and sends nothing.
func (n *Notices) Fundings(ctx context.Context, stuck []StuckFunding, feeSkipped int64) error {
	if len(stuck) == 0 && feeSkipped == 0 {
		return nil
	}
	var parts []string
	var body strings.Builder
	if len(stuck) > 0 {
		parts = append(parts, plural(int64(len(stuck)), "funding not seen arriving", "fundings not seen arriving"))
		body.WriteString("Sent and not seen arriving\n\n")
		for _, item := range stuck {
			fmt.Fprintf(&body, "%s from %s via %s  wallet %s  sent %s UTC\n%s%s\n\n", item.Purpose, item.SourceChain, item.Adapter, short(item.Wallet),
				item.SubmittedAt.UTC().Format("2006-01-02 15:04"), explorers[item.SourceChain], item.SourceTxHash)
		}
		body.WriteString("The holder's funds left their wallet on the source chain. Check the route on Delora's BridgeScan with the hash above; Delora's tracking names refund_pending or refunded when a bridge returns the funds.\n\n")
	}
	if feeSkipped > 0 {
		parts = append(parts, plural(feeSkipped, "quote skipped the integrator fee", "quotes skipped the integrator fee"))
		body.WriteString("Delora answered INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED: the integration named by DELORA_INTEGRATOR has no fee wallet set in Delora's dashboard, so the Fund step charged no fee.\n")
	}
	return n.keep(ctx, "fundings", "Seametry: "+strings.Join(parts, ", "), body.String())
}
