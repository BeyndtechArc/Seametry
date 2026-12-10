# The Fund step, and why it uses Delora's API

**Date:** 10 December 2026

## Decision

When a buy stops because the Solana wallet does not hold enough, Seametry now
offers to fund it from another chain. The holder signs one transfer in an EVM
wallet (USDC on Base, Ethereum, Arbitrum, Optimism or Polygon, or USDT on
Base), and
Delora bridges it into the connected Solana wallet. Seametry calls Delora's
API from its own server and shows its own screens. It launches with a
Seametry funding fee of 0.05% of the amount sent, later raised to 0.1% (see
the last section).

## In plain words

**1. The API behind our own screens, not Delora's widget.**
The widget would need the Content-Security-Policy loosened (it calls many
chains' RPCs and loads logos from other origins), it fetches quotes in the
browser where Seametry cannot check them, and it is an open swap box where the
Fund step must be locked to one wallet and one asset. With the API, Seametry's
server asks for the quote, checks it, and signs over exactly what the wallet
will sign, as the Allocation already does. The CSP did not change. No EVM
library was added either: the few wallet calls (EIP-6963 discovery, chain
switch, approve, send, receipt) are written out in `src/lib/wallet/evm-wallet.ts`,
and the server makes no EVM RPC call at all.

**2. The key stays on the server.**
`DELORA_API_KEY` is read only by `src/lib/fund/delora.ts`, which is
server-only, and sent to Delora as a header. The browser talks only to
`/api/fund/*`. A test builds the app and greps the browser code for the
variable name and for `api.delora.build`; neither appears.

**3. Every quote is checked before a wallet sees it.**
The call must go to the Delora Diamond Seametry reviewed for that chain (and
the chain list Delora serves must still name it, or funding from that chain
pauses), through a function selector seen in captured quotes, for the tokens,
chains, sender and amount asked, with no native value on a token transfer, and
a minimum out no wider than the Allocation's slippage. The approval asked of
the wallet is for that exact amount, never unlimited.
*A limit we could not close:* the receiver of a Relay route is not inside the
calldata (Relay keeps it in its own order), so Seametry checks the receiver
Delora echoes back in the route, not the bytes. A Delora that lied about the
receiver would pass this check.

**4. The destination chain decides whether money arrived.**
Delora's status (`success`, `bridge_pending` and so on) feeds the progress
line only. A funding is "arrived" when the Solana wallet's own balance rose by
at least the quote's minimum since the quote was made, read by the web route
while the dialog is open and, for USDC, by the Go settle pass from the
wallet's token account history. A test has Delora say `success` while the
chain shows nothing, and the funding stays unarrived. A funding unseen after
an hour is marked stuck and mailed to the team inbox; a later arrival still
settles it.
*Example:* you send 25 USDC from Base. Delora says the bridge finished. Until
your Solana USDC balance is up by at least the quoted minimum, Seametry says
it has not arrived and does not start the buy.

**5. A 0.05% fee at launch, changed by an environment variable.**
The plan proposed no fee at launch. Storm chose 0.05% instead. It is sent to
Delora as `fee=0.0005` with the integrator name, so Delora pays it to the
fee wallet registered for that integrator. `DELORA_FUNDING_FEE=0.001` makes it
0.1% with no code change; anything that is not a whole number of basis points,
or above 1%, is refused. Every funding records the basis points it was quoted
at. If Delora answers that the integrator has no fee wallet, it skips the fee
and says so: the quote is still offered, the warning is recorded on the
funding, and the settle pass mails a count of such quotes.

**6. Gas for a fresh wallet is a second transfer.**
A wallet new to Solana may hold no SOL for network fees. Delora quotes one
destination token per transfer, so it cannot deliver USDC and SOL in one
quote. The buy's refusal now says what it measured as short, USDC or SOL, and
the Fund step quotes that: USDC first if both are short, then SOL. Once the
USDC arrives, the buy runs again and stops on the SOL shortfall if there is
one, which the same dialog offers to fund.
*Cost:* two signatures and two bridge fees for a wallet short of both.

**7. Redeem and payout are not routed through Delora.**
Melting shares back into their parts is meant to be unblockable by anyone,
Seametry included. Putting a vendor's API and upgradeable contract in that
path would make it depend on them. A "send proceeds to another chain" step
could come later as a separate choice after a sale completes; it is not part
of this change.

## What this change does not do yet

- Fund from a Solana wallet, or from Robinhood Chain (listed, switched off).
- A daily funding cap; only a per-funding cap (`FUNDING_MAX_ATOMS`).
- A per-user quote limit; only 150 requests a minute to Delora, counted per
  server instance.
- An admin list of fundings. The alerts exist; the admin view does not.
- An alert when Delora's Diamond changes its facets.
- Growth projections of the new outbox and funnel kinds; they count as
  unrecognised there until projected.

## How it was checked

Offline only: Delora's quotes and chain list captured from its public API
without a key (`shared/fixtures/delora/`), the status shape from its
documentation, and a scripted EVM wallet in Playwright. No transaction was
sent on any chain. The first real funding is a small Base to Solana transfer
Storm signs himself before this is merged.

## A standalone "Fund wallet", 10 December 2026

The same Fund step can now be opened without a shortfall, from "Fund wallet"
under "Receiving wallet" on the Allocation order sheet (beside the steps on a
wide screen, inside the Buy step on a phone). The holder chooses USDC or SOL
for fees and types the amount to arrive. The quote, checks, signed terms,
records and arrival check are the ones the 402 path uses. Once the funds
arrive, the sheet offers "Close Fund wallet" and the header's wallet balances
are read again; no buy starts. The button is shown only when the deployment
has every variable the Fund step needs, the same check that makes
`/api/fund/quote` answer 503.

The funnel records `fund_opened` for both ways in. The funnel schema has no
field for where a step was opened (its `raw_kind` is only for unrecognised
kinds), so standalone and shortfall openings are not told apart yet.

## One Fees line on the Fund quote, 10 December 2026

The quote showed "Seametry funding fee 0.05%" as its own row, beside a note
that Delora's fee and the bridge's costs sit in the difference between what is
sent and what arrives. The row is now one "Fees" line with that whole
difference, as an amount in a stablecoin and a percentage of what is sent.
The fee configuration and what is recorded are unchanged: 5 bps is still sent
to Delora and recorded on the funding.

How the line is computed (`clients/web/src/lib/fund/cost.ts`, bigint only):

- USDC to USDC, the same stablecoin on both sides: what is sent minus the
  expected output, in atoms. The captured Base quote for 25 USDC sent and
  24.876481 USDC expected gives 0.123519 USDC, 0.49%.
- USDT to USDC, or USDC to SOL: both sides are valued in USD with the
  `usd.originCurrency.priceUSD` and `usd.destinationCurrency.priceUSD` Delora
  returns, and the difference is converted into the settlement stablecoin at
  that token's price: the destination USDC, or for a SOL funding the USDC
  sent. The captured Base USDT quote gives 0.149205 USDC, 0.60%; the captured
  Base USDC to SOL quote gives 0.013148 USDC, 0.66%.
- Different tokens with no USD prices: the fee lines in Delora's `fees.breakdown`
  that it counts in its total (`includedInTotal` not false) are summed in USD.
  With no settlement price either, one USD is taken as one stablecoin. Without
  the sent token's price no percentage is shown. This misses anything Delora
  does not list, so it can understate the cost.
- Nothing usable: the line reads "Not stated in this quote" rather than a guess.

Rounding is half up, for the amount to the token's atoms and the percentage
to two decimals. An output worth more than the input reads as no cost.

## Funding fee default raised to 0.1%, 10 December 2026

The default Seametry funding fee is now 0.1% (`DELORA_FUNDING_FEE` default
`0.001`, recorded as `integrator_fee_bps` 10). Storm chose it after asking what
others charge (see the pull
request and the fee comparison of that date). `DELORA_FUNDING_FEE=0.0005`
brings back 0.05%.

Delora's quote reference says the integrator `fee` "Must be between `0` and
`0.1` inclusive" and "can be provided only with `integrator`"
(https://docs.delora.build/api-reference/endpoint/get-a-quote-for-a-token-transfer,
read 10 December 2026). A public quote on the same day with `fee=0.001` and an
unregistered integrator string was accepted; `fee=0.11` was refused with
"fee must not be greater than 0.1". So 0.001 is within Delora's range.

Delora's own fee is separate. The quote reference says `amount` is "what the
user sends ... before Delora and integrator fees", and the API key is an
"Optional API key for higher rate limits and fee rules". Public quotes with no
key, on 10 December 2026, showed 25 USDC asked and `inputAmount` 24.962500, a
0.15% reduction. Whether a key-tied 0.05% replaces that, and whether our own
integrator fee sits on top of it, cannot be checked without the key, and no
key is used here. **[Ask Delora]**
