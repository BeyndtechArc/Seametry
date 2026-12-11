Surface:     Web app, the Fund wallet sheet (header wallet menu and the order
             sheet's Receiving wallet) and the Fund step inside the 402
             shortfall dialog (clients/web/src/app/app/allocation/fund.tsx).
Template:    none new. Modal sheet holding a transfer composed like the
             bridge and swap panels holders already use elsewhere: what
             leaves on top, what arrives below, the terms, one action.
Question:    What do I send, from which chain, what arrives in this wallet,
             what does it cost, and what do I press next?
Sections:    1 You send: which token on which chain, from which EVM wallet,
               and how much the quote asks for.
             2 You receive: USDC or SOL, into this Solana wallet, and how
               much should arrive (typed, or fixed by the shortfall).
             3 Terms, once quoted: arrives at least, expected, fees, route,
               time, Delora's contract.
             4 Progress, once sent: sent, bridging, arrived, with the
               transfer and the bridge tracker.
             5 The one action, named for the next step, and the Powered by
               Delora tag.
Components:  Modal sheet (title aside added: one Info note), Asset select
             (new), Transfer card (new), Key, Continue action, Quiet
             action, Step register, Callout, Id, Info note, Lot mark.
Data:        FUND_SOURCES (lib/chains/registry.ts) for the chains and
             tokens; the quote from POST /api/fund/quote (amount, minOut,
             expectedOut, cost, adapter, estimatedTimeSec, spender);
             /api/fund/status while watching. Logos are vendored under
             public/fund: chain marks from Delora's types repository
             (src/assets/icons/chains), token marks from Trust Wallet's
             assets repository, resized to 96px. No figure is shown before
             the quote states it: You send reads "Set by the quote" until
             then.
States:      default: both cards, the source select and amount field, the
             Key reads the next step. loading: looking for EVM wallets (the
             Key busy, "Looking for a wallet"), quoting (Key busy, "Getting
             a quote"), signing (Key busy, "Waiting for wallet", the step
             named above it). empty: no EVM wallet in this browser (no Key;
             a sentence and the address to send to). stale: a quote past
             its expiry is replaced before sending, as before. unavailable:
             funding not offered, the sheet is not reachable (unchanged).
             error: a refused amount under the receive card; a stopped
             transfer as a blocked Callout with Start again, or the
             trackers once funds left.
Ceremony:    none.
Names:       Fund wallet, You send, You receive, Pay with, Arrives as,
             Amount to arrive, Set by the quote, Get a quote, Approve and
             send, Connect <wallet>, Connect EVM wallet, Powered by Delora,
             Sent on <chain>, Bridging, Arrived, Close Fund wallet,
             Continue to buy, Start again.
Assumptions: 1. The Delora tag is words, not Delora's logo: no logo file is
             published in Delora's repositories and its use was not cleared.
             2. Several EVM wallets in one browser: the Key reads "Connect
             EVM wallet" and opens the list of them; one wallet is
             connected by the Key directly.
             3. The amount is typed on the receive side because the quote
             is sized to what arrives; the send side is the quote's answer.
             4. The prose that explained custody and fees moves into the
             Info note beside the title; the fee itself stays a line in the
             terms, so the note is never the only place it appears.
