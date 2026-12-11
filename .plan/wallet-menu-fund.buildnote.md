Surface:     Web app header (clients/web, the App shell's Wallet state).
Template:    none new. The Wallet state contract in components.md, revised
             first, composed from List rows (@seametry/ui/list), Id, the
             Network badge and the existing Fund wallet sheet.
Question:    Which wallet and account am I in, what does it hold, and how
             do I fund it, switch it, or leave?
Sections:    1 The wallet: which wallet, on which network, at which
               address, holding what (with source and age), and what can I
               do with it: Fund wallet, Switch wallet, Disconnect wallet.
             2 The account, when signed in: who, how it signs in, which
               wallets are linked (the connected one tagged), and Link
               another wallet or Sign out.
Components:  Wallet state (revised), List and List row, Id, Network badge,
             Modal sheet holding the Fund step (FundWalletSheet, now one
             composition shared with the order sheet's Receiving wallet).
Data:        /api/wallet/balances as before; the linked wallets and sign-in
             methods as before; fundConfig() on the server decides
             fundingOffered once in the app layout, so the browser learns
             only that funding is offered, never a key. The chain names in
             the Fund row come from FUND_SOURCES in lib/chains/registry.ts.
States:      default: both sections. loading: the holdings note names the
             network being read, linked wallets say they are being read.
             empty: "No wallet linked yet." unavailable: balances name their
             reason. error: wrong network and an unlinked wallet keep their
             alerts above the ledger. Funding not offered (no Delora
             configuration, a devnet page, or a wallet on another network):
             the Fund wallet row is absent rather than disabled, since
             nothing the holder does in the menu would enable it.
Ceremony:    none.
Names:       Fund wallet, Switch wallet, Disconnect wallet, Link another
             wallet, Link a wallet, Sign out, Linked wallets, Connected.
Assumptions: 1. Fund wallet is offered on mainnet pages only: funding
             arrives on Solana mainnet, and the devnet rooms (Alloys,
             Compose) would otherwise fund a wallet they do not read.
             2. The rows' sentences say what follows the click; they are
             visual help and the row's accessible name stays the action.
             3. The order sheet keeps its own Fund wallet under Receiving
             wallet; both open the one FundWalletSheet.
