Surface:     Web app, the Fund wallet sheet (header wallet menu and the order
             sheet's Receiving wallet) and the Fund step inside the 402
             shortfall dialog (clients/web/src/app/app/allocation/fund.tsx).
Template:    none new. Modal sheet holding a transfer composed like the
             bridge and swap panels holders already use elsewhere: what
             leaves on top, what arrives below, the terms, one action.
Question:    What do I send, from which chain, what arrives in this wallet,
             what does it cost, and what do I press next?
Sections:    1 You send: which token on which chain, from which EVM wallet
               (a micro Id), how much (typed in the standalone sheet, the
               quote's answer in the shortfall dialog), what that wallet
               holds of it, and quick amounts of that balance.
             2 You receive, once a quote states it (from the start in the
               shortfall dialog): USDC or SOL, into this Solana wallet (a
               micro Id), at least how much arrives, and what the wallet
               holds of it now.
             3 Terms, once quoted: arrives at least, expected, fees, route,
               time, Delora's contract.
             4 Progress, once sent: sent, bridging, arrived, with the
               transfer and the bridge tracker.
             5 The one action, named for the next step, and the Powered by
               Delora tag.
Components:  Modal sheet (title aside added: one Info note), Asset select
             (new), Transfer card (new; now set one tone into the sheet),
             Key, Continue action, Quiet action, Step register, Callout, Id
             (micro size added), Info note, Lot mark, Toast (a funding that
             arrived, after the sheet closes).
Data:        FUND_SOURCES (lib/chains/registry.ts) for the chains and
             tokens; GET /api/fund/sources for the EVM wallet's balance of
             every source token, read through each chain's public RPC;
             /api/wallet/balances (mainnet) for the Solana wallet's USDC and
             SOL; the quote from POST /api/fund/quote, fixed by targetAtoms
             or sourceAtoms (amount, minOut,
             expectedOut, cost, adapter, estimatedTimeSec, spender);
             POST /api/fund/preflight just before signing, which asks the
             source chain's public RPC (eth_estimateGas) whether it would
             run the quoted call; /api/fund/status while watching. Logos are vendored under
             public/fund: chain marks from Delora's types repository
             (src/assets/icons/chains), token marks from Trust Wallet's
             assets repository, resized to 96px. No figure is shown before
             the quote states it: the receiving card is not shown until
             then (Storm, 12 December 2026, after "Set by the quote" read as
             confusing on 11 December and an empty receive field still
             read as a second thing to fill). The EVM wallet's shared
             accounts are asked by eth_accounts as the sheet opens, which
             opens no prompt, so a wallet already connected to this site
             shows its balances and quick amounts at once.
States:      default: the send card alone in the standalone sheet (both
             in the shortfall dialog), the source select and amount
             field, the Key reads the next step; quoted adds the receive
             card with the quote's figure, and choosing what arrives on it
             asks again for the same amount. loading: looking for EVM wallets (the
             Key busy, "Looking for a wallet"), quoting (Key busy, "Getting
             a quote"), signing (Key busy, "Waiting for wallet", the step
             named above it). empty: no EVM wallet in this browser (no Key;
             a sentence and the address to send to). stale: a quote past
             its expiry is replaced before sending, as before. unavailable:
             funding not offered, the sheet is not reachable (unchanged).
             error: a refused amount under the send card; a stopped
             transfer as a blocked Callout with Start again, or the
             trackers once funds left. A stop names what did not happen
             (switching, approving, sending) and, where Seametry checked
             first, why: too little of the token, or none of the chain's
             coin for the network fee, read through the wallet on the
             chain it signs, or the node's reason when the chain would
             refuse the call, asked on the server because Phantom refused
             eth_estimateGas with "Missing or invalid parameters"; a check
             that cannot be made leaves the wallet's own simulation to
             decide. The blocked Callout's mark is red. Start
             again clears both amounts and reads both balances again.
             arrived: the step register in the sheet, and once the sheet
             closes a finished Toast, "Funds arrived", whose body reads the
             transfer on the source chain's explorer.
Ceremony:    none.
Names:       Fund wallet, You send, You receive, Pay with, Arrives as,
             Amount to send, Balance, Funds arrived,
             25%, 50%, 75%, Max, Funding stopped, Get a quote, Approve and
             send, Connect <wallet>, Connect EVM wallet, Powered by Delora,
             Sent on <chain>, Bridging, Arrived, Close Fund wallet,
             Continue to buy, Start again.
Assumptions: 0. Reversing the direction (Solana out to an EVM chain) is
             not offered: the Fund step's decision record keeps Solana-origin
             funding out of this phase, so the direction cell stays a mark.
             Balances show the figure and the time read; the endpoint is in
             the title rather than a second line, to keep the card's foot
             one line.
             1. The Delora tag is words, not Delora's logo: no logo file is
             published in Delora's repositories and its use was not cleared.
             2. Several EVM wallets in one browser: the Key reads "Connect
             EVM wallet" and opens the list of them; one wallet is
             connected by the Key directly.
             3. The standalone sheet is fixed by what is sent, read against
             the balance beside it; typing what should arrive is no longer
             offered there, so arrivalTarget and its refusals are deleted.
             The shortfall dialog still quotes toward its fixed arrival.
             4. The prose that explained custody and fees moves into the
             Info note beside the title; the fee itself stays a line in the
             terms, so the note is never the only place it appears.
             5. The success toast waits for the sheet to close: the open
             sheet is a modal dialog that covers and inerts the page, so a
             toast beside it could be neither seen nor pressed, and the
             sheet already shows the arrival. A funding the holder closes
             the sheet on before it arrives is not watched by the page
             (unchanged), so it raises no toast.
             6. While a changed arrival asset is requoted the receive card
             leaves and returns with the new quote, as on any requote.
             7. The account menu drops "No email yet": an account without
             an email shows its short id first.
