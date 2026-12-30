# Documentation

**Last substantive change:** 30 December 2026.

---

## How this documentation works

The previous documentation set was written as layers: a revision, then a
revision that superseded it in part, then a reconciliation record that
superseded both in part. Every reader, human or agent, had to reconstruct
authority from banners before they could trust a sentence. That is the defect
this structure exists to remove.

Four rules:

**1. One topic, one owner.** Every subject has exactly one document that owns
it. That document is current. If two documents would disagree, one of them is
wrong about what it owns, and the fix is to move the content, not to add a
banner.

**2. Living documents are edited, never layered.** There are no revision
numbers and no "superseded in part" notices on a living document. When
something changes, the owning document is edited. Its header carries the date
of the last substantive change and nothing else.

**3. History lives in `decisions/`.** Why a decision was made is valuable and
permanent. It goes in an append only decision record, which is explicitly
historical and therefore cannot conflict with anything. Read a decision record
for reasoning, never for current state.

**4. Retired documents go to `archive/` with a stamp.** They are not deleted,
because they hold reasoning and evidence. They carry a header saying they are
not binding and what replaced them. Nothing in `archive/` may be cited in a
decision or built from.

---

## The map

### Foundation

| Document | Owns | Does not own |
|---|---|---|
| [PRODUCT_ARCHITECTURE.md](PRODUCT_ARCHITECTURE.md) | What Seametry is, the problem and its evidence, users, the four surfaces, the Terminal's shape, product lines, the capability to revenue map, phasing, positioning, risks | Service boundaries, engineering rules, brand |
| [SERVICE_CATALOG.md](SERVICE_CATALOG.md) | Service boundaries, data ownership per service, contracts, deployment topology, extraction criteria, the event catalog. Also the Registry specifics: grades, prerogative decoding, live multiplier resolution, quarantine | Product scope, engineering rules |
| [ENGINEERING_STANDARD.md](ENGINEERING_STANDARD.md) | Rules that hold everywhere: authority, decimals, time, evidence, point in time state, unknown values, determinism, idempotency, schema change, execution safety, receipts and redaction, degradation, asynchrony, dependencies, language, testing, observability, security | Product scope, service boundaries |

Read all three before writing code. They are short on purpose.

### Surfaces and product lines

| Document | Owns | Status |
|---|---|---|
| [prd/HALL.md](prd/HALL.md) | The Hall on-chain program: guarantees, instructions, arithmetic, prerogative handling, the devnet demonstration | Live. **The product.** Devnet is phase 1, mainnet is phase 3 |
| [prd/BASKET_DOMAIN.md](prd/BASKET_DOMAIN.md) | Off chain basket valuation, weighting and drift, whole-alloy delivery evaluation, acquisition planning | Live. Recipe arithmetic is in the core; the web now executes the direct-Allocation subset and curated equal-weight templates, while reusable core NAV/drift/path planning remains open |
| [prd/MOBILE.md](prd/MOBILE.md) | Mobile holding, monitoring, and approval surface | Live. Phase 2. Deliberately not a consumer brokerage |
| [prd/SITE.md](prd/SITE.md) | The business pages: landing, and later pricing and legal | Live. Phase 1. Front door to the Explorer by link, not a fifth surface, not its deployment |
| [prd/DOCS.md](prd/DOCS.md) | The public docs at `/docs`: how they are built, the page tree, search, and the pages that explain the mechanism (how it works, the Key, the exit) | Live. Phase 1. Shell, search and the three migrated pages built 12 October 2026; the rest of the tree is specified, not written |
| [prd/EXPLORER.md](prd/EXPLORER.md) | Public Explorer: the catalogue, the verification ritual, instrument pages, evidence pages, the Hall demonstration, hallmarks | Live. Phase 1. Evidence only, since 27 September 2026 |
| [prd/TERMINAL.md](prd/TERMINAL.md) | Terminal: the creation and redemption console | Live, short. Phase 2. Allocation execution and optional routed-quote history exist in the web app; the professional Alloy NAV/share-price workbench does not |
| [prd/API.md](prd/API.md) | The public API: contract, response model, resources, sign-in and keys, entitlements and metering, streaming, the storage behind it, and the order the server is built in | Live. Step A0 (the contract, its Go and TypeScript generation, the drift check, and the service boundary test) is built; the rest is specified, not built. Serves the Explorer from phase 1; the metered product is phase 3 |
| [prd/ADMIN.md](prd/ADMIN.md) | The GTM Admin at `/admin`: who may open it, and the one definition of every figure it shows (volume, fee revenue, tip cost, wallet states, funnel, reliability, sources, email opt-ins) | Live. Admin API and the Overview, Sources, Wallets, Activity and Email opt-in views built 27 October 2026; Baskets and instruments view, wallet CSV export and the linked column are not built |

### Methodologies

| Document | Owns |
|---|---|
| [methodologies/SEAMETRY_EQUAL_WEIGHT_THEMATIC_V0.md](methodologies/SEAMETRY_EQUAL_WEIGHT_THEMATIC_V0.md) | Published-rule direct-wallet thematic Allocations: eligibility, duplicate issuer choice, equal weighting, review, drift and reference-series semantics |

### Brand, and the design system

| Document | Owns |
|---|---|
| [`.claude/skills/seametry-design/`](../.claude/skills/seametry-design/SKILL.md) | **Every executable design decision.** Tokens, colour, type, space, radius, motion values, component contracts, page templates, interface voice, and the linter that enforces them. Invoked automatically for any work that creates or changes UI |
| [BRAND_AND_WORLD.md](BRAND_AND_WORLD.md) | The world and its canon, the naming register, the world to code name map, the liturgy, which moments are ceremonies, the canonical outward lines (the one-liner, the pitch, the judges' answers). Holds no executable design value |
| [THESIS.md](THESIS.md) | The economic and product thesis, and its public page at `/thesis`, which states nothing this document does not |
| [CRAFT.md](CRAFT.md) | Library evaluations and the reasoning behind them |
| [STORM-VOICE-SYSTEM.md](STORM-VOICE-SYSTEM.md) | The process for writing and checking outward copy: a pitch line, a deck, a tweet, an email. Extends `voice.md`'s register to longer forms; does not restate it or the canonical lines in `BRAND_AND_WORLD.md` |

The split is execution against canon. The skill says what a surface must do and
fails the build when it does not. The world document says what things are
called and why the world is the way it is. When a value is in dispute, the
token file wins, because it is the only one a build reads.

The name map in `BRAND_AND_WORLD.md` section 4 is the only source for which
world name corresponds to which code name. World names live in interfaces.
Literal names live in code and in every external contract.

### History

| Document | What it is |
|---|---|
| [decisions/2026-12-30-built-public-pages.md](decisions/2026-12-30-built-public-pages.md) | Why the public pages stopped rendering per request: built once under a policy of script hashes, the nonce kept for pages with signed-in state or live data, and why that takes two builds |
| [decisions/2026-10-18-hall-pre-audit-fixes.md](decisions/2026-10-18-hall-pre-audit-fixes.md) | The Hall's own pre-audit review: transfer-hook accounts never carried, a free strike after a total seizure, dust donations postponing vesting; what each meant in plain words and how it was fixed |
| [decisions/2026-10-16-activity-record.md](decisions/2026-10-16-activity-record.md) | Why Seametry began recording quotes, refusals, legs and funnel steps by wallet in Execution's schema, the three sources a row can have, and why a Vercel-reachable database, third-party analytics and page-view tracking were rejected |
| [decisions/2026-10-11-reference-market-data.md](decisions/2026-10-11-reference-market-data.md) | Why an oracle-free, fixed-notional Jupiter quote history replaces the Pyth adapter; the Hall remains price-blind and execution requires fresh simulation |
| [decisions/2026-09-27-explorer-stays-separate.md](decisions/2026-09-27-explorer-stays-separate.md) | Why the Explorer was pulled back out of the Next.js app days after joining it: a real, Chromium-proven CSP conflict with React's inline hydration script, and the Cloudflare Pages plus Vercel split that resolved it |
| [decisions/2026-09-27-web-app-and-payments.md](decisions/2026-09-27-web-app-and-payments.md) | Why the Explorer, Terminal and business pages briefly became one Next.js app (partly reversed above), why the Explorer narrowed to evidence only, and why Vercel, Fly and x402 with USDC replaced the earlier hosting and payment shape |
| [decisions/2026-09-27-repository-layout.md](decisions/2026-09-27-repository-layout.md) | Why the repository splits into server, chain, clients and contracts, why Go runs from the root through `go.work`, and which free hosts were checked and why each was kept or excluded |
| [decisions/2026-09-24-depth-at-size.md](decisions/2026-09-24-depth-at-size.md) | What executable depth looked like across seven live instruments, why a refusal is an observation, and every assumption made to get a ceiling |
| [decisions/2026-09-23-oracles-on-chain.md](decisions/2026-09-23-oracles-on-chain.md) | Why oracle values are read from Solana accounts rather than credentialed APIs, what was measured, and what it costs |
| [decisions/2026-09-23-etf-spine.md](decisions/2026-09-23-etf-spine.md) | Why baskets became the spine and intelligence became the admission standard, the open authorized participant wedge, why lending is excluded, why one process, why retention became policy |
| [decisions/2026-09-22-reconciliation.md](decisions/2026-09-22-reconciliation.md) | Why Go became the single authority, why Redis was dropped, why public receipts are separately constructed and salted, why unknown enums stay observable |
| [archive/](archive/) | Nine retired documents, each stamped with what replaced it |

---

## Where to start

**Building a service:** `ENGINEERING_STANDARD.md`, then `SERVICE_CATALOG.md`
for the service you are touching, then the contract in `contracts/openapi/`.

**Building a surface:** `PRODUCT_ARCHITECTURE.md` sections 4 and 5, then the
surface's PRD, then `BRAND_AND_WORLD.md` sections 6 to 9 for the liturgy,
voice, and visual language, then `CRAFT.md`.

**Writing copy:** `BRAND_AND_WORLD.md` section 7, and
`ENGINEERING_STANDARD.md` section 16 for the hard prohibitions.

**Deciding whether something belongs in the product:**
`PRODUCT_ARCHITECTURE.md` section 7. A feature that cannot name an owning
service, a data asset, a user, and a revenue surface does not get built.

---

## Changing a document

1. Find the owner in the map above. Edit it. Update its last substantive
   change date.
2. If the change reverses a previous decision, add a record to `decisions/`
   saying what changed and why, then make the edit. The record is history; the
   living document is truth.
3. If you find two documents disagreeing, that is a defect in this structure.
   Fix ownership, do not add a note explaining the disagreement.
4. If a document is retired, stamp it and move it to `archive/`. Do not delete
   it and do not leave it in place.

---

## Open items

Tracked here because an untracked gap becomes folklore.

**Documentation**

- The validation record in `PRODUCT_ARCHITECTURE.md` section 11 needs the
  pitch clinic's exact date, which is currently recorded only as
  "September 2026, ahead of Stocklana".
- `archive/CLAIMS_AND_LIMITATIONS.md` claims a reproduced UNHx transaction and
  state split, but no raw UNHx payload exists in `shared/fixtures/` or
  `shared/evidence/`.
  It stays archived, not moved, until UNHx is captured and the claim
  reproduced, or the specific claims are dropped.
- The build prompt set in `archive/seametry-03-prompts.md` needs regenerating
  against the current architecture. Its invariants and its list of tasks that
  cannot be delegated remain valid input.
- No Terminal craft guidance exists in `CRAFT.md`.

**Code**

Built and tested: `server/internal/canonical`, `merkle`, `amount`, `registry`,
`receipt`, `transport`, `solana`, `liquidity`, `policy` and `basket`, with
shared vectors and goldens in `shared/spec/`, captured fixtures for mainnet mints and
aggregator responses, a generated Explorer, and CI.

- The retired TypeScript `preflight` flagged missing, closed and divergent
  reference prices from Chainlink and Stork, using floating point percentages.
  `server/internal/policy` has no counterpart for those three flags, because oracle
  values are to be read from chain and that read is not built. Whatever replaces
  them must use integer arithmetic.
- `chain/programs/hall` holds the Hall's arithmetic (`recipe.rs`), which
  reproduces every scenario in `shared/spec/recipe/vectors.json` and
  `shared/spec/claims/vectors.json`. All five instructions (`initialize_alloy`,
  `create`, `redeem`, `withdraw`, `sync`) are written and tested in litesvm.
  Seeded random sequences check the HALL section 5 properties over strikes,
  melts, withdrawals, donations, seizures and freezes
  (`chain/programs/hall/tests/properties.rs`). `issuer_powers.rs` runs steps 4
  to 8 of the HALL section 7 demonstration against real Token-2022 mints with
  the extension set reported for xStocks, in litesvm. The register's Hall is
  deployed to devnet at `GB1hX1FXQcAUWU23Ji6RtvhTzCKz84ScUsBeD7CqQnjE` (4
  October 2026), empty so that Alloys there are only ones founded on purpose.
  The first deployment, `4wmfRdQguyhGCvZe4FXHo7Kpx5aWbRBHPBbs8k6XRjDx`, holds
  the 47 test Alloys the Hall cannot close and now serves only the proof
  scripts as a scratch Hall, the in-app demo having been retired on 8 October
  2026; both are built from the same source and differ only in the compiled-in
  program id. `chain/tools/devnet-demo` ran the eight scenarios on the first
  deployment, recorded with signatures in
  `shared/evidence/hall-demo/transcript-devnet.json` and shown on the
  Explorer's Hall page beside the simulator run; that run has not been
  repeated on the new address. Not done: the multiplier
  step (its initializer takes a float), a devnet run that waits out a vest,
  Trident fuzzing, the twelve constituent transaction and transfer-hook
  accounts. The toolchain (Solana CLI 4.3.0, Anchor
  1.2.0, Rust 1.98.1) builds an Anchor program and runs its litesvm test
  natively on Windows, verified on the `anchor init` template on 25 September
  2026. WSL is not required. `anchor build` emitted SBPF v3, which litesvm
  0.10.0 rejected with `InvalidAccountData`; `cargo-build-sbf --arch v0` gave an
  ELF it loaded and the test passed. The Hall's tests must build with
  `--arch v0` until litesvm accepts v3.
- Nothing is anchored on chain, so the verification ritual ends at the
  published root rather than at a transaction.
- Depth is measured for buying only. Selling into USDC is unmeasured and can
  differ sharply on a thin pool.
- The depth ceiling of 100 basis points is an assumption, recorded in
  `decisions/2026-09-24-depth-at-size.md` with the rest.
- CI does not enforce the no-float rule outside `server/internal/canonical`, where it
  is checked at runtime.
- `-race` does not run on a Windows developer machine because it needs cgo.
  CI runs it on Linux.

**External**

- Backpack Securities' dividend mechanism is unconfirmed: a multiplier change
  or newly minted tokens. It is settled by capturing mint fixtures, not by
  reading documentation. The survey in `shared/evidence/` covers xStocks only.
- Stocklana submission closes 25 September 2026, 16:00 ET, judging through
  2 October. Confirmed at hackathons.solana.com on 23 September 2026. The
  deadline shapes which release is cut and nothing else.
