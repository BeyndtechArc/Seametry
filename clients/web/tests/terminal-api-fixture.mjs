import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { PublicKey } from "@solana/web3.js";
import { readFileSync, readdirSync } from "node:fs";
import admissions from "../../../shared/evidence/admissions.json" with { type: "json" };

// Jupiter quotes recorded on mainnet, 4 October 2026, for 100 USDC, in each
// stock's own atoms. TQQQx answers with no route, as CATx, PALLx and CRDAx
// did that day, so the unpriceable state is exercised by every run.
const recordedQuotes = { NFLXx: "14749760", AAPLx: "29863749", STRKx: "109429622" };
const symbolOf = new Map(admissions.instruments.map((admission) => [admission.instrument.mint, admission.instrument.symbol]));
// The first quote for each mint is refused with 429 and retry-after: 0, as
// Jupiter's free plan does past one request a second, so every run proves
// the client waits it out instead of reporting a rate limit as a market.
const rateLimited = new Set();
// When each quote arrived, so a test can measure the app's own pacing.
const quoteArrivals = [];
// Activity reports the web routes sent, in arrival order.
const activityReports = [];

const observedAt = "2026-09-29T12:00:00Z";
const meta = {
  served_at: observedAt,
  as_of: observedAt,
  completeness: "complete",
  cluster: "mainnet",
};
const alloyMeta = { ...meta, cluster: "devnet" };
const alloyAddress = "6BD6PprLyhiLeXKTAiLRA2hyMwUqMzpQPzftabQuduQ";
const metadataAlloyAddress = "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d";
const alloy = {
  address: alloyAddress,
  sponsor: "Sponsor1111111111111111111111111111111111111",
  share_mint: "ShareMint11111111111111111111111111111111111",
  id: "1790627156984",
  supply: "1000000",
  locked_genesis: "1000000",
  cluster: "devnet",
  legs: [
    {
      mint: "94L9f6NLadaF9YcDffBw4Ub7tsJb9BJBmFqCUm3zovwH",
      ledger: { atoms: "5000000", scale: 6 },
      pending: { atoms: "0", scale: 6 },
      unclaimed: { atoms: "0", scale: 6 },
      held_back: false,
    },
    {
      mint: "ADcBszQLxMZ4jfcvuTtYpvhDXSeLNHi4MhHFHQrerKyw",
      ledger: { atoms: "3000000", scale: 6 },
      pending: { atoms: "0", scale: 6 },
      unclaimed: { atoms: "1200", scale: 6 },
      held_back: true,
      held_back_reason: "The issuer currently prevents this Hall account from delivering.",
    },
  ],
};
const metadataAlloy = {
  ...alloy,
  address: metadataAlloyAddress,
  metadata: {
    name: "Fixture Alloy",
    symbol: "FIX",
    uri: `https://www.seametry.xyz/alloys/${metadataAlloyAddress}/metadata.json`,
  },
};
// Terms for one whole share (1,000,000 share atoms) of an Alloy whose
// 1,000,000 share atoms hold 5,000,000 and 3,000,000 atoms of its two legs.
const terms = {
  shares: "1000000",
  legs: [
    { stock: alloy.legs[0].mint, amount: { atoms: "5000000", scale: 6 }, kept: { atoms: "0", scale: 6 } },
    { stock: alloy.legs[1].mint, amount: { atoms: "3000000", scale: 6 }, kept: { atoms: "0", scale: 6 } },
  ],
};

function writeJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

// Devnet as the upgradeable loader lays out the register Hall: a Program
// account pointing at its programdata, whose authority is still present.
// Bytes, not a summary, so the page is tested against the parsing it runs live.
const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const hallProgram = new PublicKey("GB1hX1FXQcAUWU23Ji6RtvhTzCKz84ScUsBeD7CqQnjE");
const [hallProgramData] = PublicKey.findProgramAddressSync([hallProgram.toBuffer()], loader);
const fixtureHallAuthority = new PublicKey(Buffer.alloc(32, 7));
const devnetSlot = 455000000;
function devnetAccount(key) {
  if (key === hallProgram.toBase58()) {
    const data = Buffer.alloc(36);
    data.writeUInt32LE(2, 0);
    hallProgramData.toBuffer().copy(data, 4);
    return { data, owner: loader, executable: true };
  }
  if (key === hallProgramData.toBase58()) {
    const data = Buffer.alloc(45);
    data.writeUInt32LE(3, 0);
    data.writeBigUInt64LE(450000000n, 4);
    data[12] = 1;
    fixtureHallAuthority.toBuffer().copy(data, 13);
    return { data, owner: loader, executable: false };
  }
  return null;
}

function devnetRpc(request, response) {
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    const call = JSON.parse(body);
    if (call.method !== "getAccountInfo") {
      writeJson(response, 200, { jsonrpc: "2.0", id: call.id, error: { code: -32601, message: `Fixture devnet answers getAccountInfo only, not ${call.method}` } });
      return;
    }
    const account = devnetAccount(call.params[0]);
    writeJson(response, 200, {
      jsonrpc: "2.0",
      id: call.id,
      result: {
        context: { slot: devnetSlot, apiVersion: "2.2.0" },
        value: account && {
          data: [account.data.toString("base64"), "base64"],
          executable: account.executable,
          lamports: 1,
          owner: account.owner.toBase58(),
          rentEpoch: 0,
          space: account.data.length,
        },
      },
    });
  });
}

// The Gateway's /v1/admin answers for each fixture account. Figures are
// integer atoms at scale 6 like the Gateway's; every value here is fixture
// data, chosen so a test can find it on the page.
const adminNow = "2026-10-27T12:00:00Z";
const adminMeta = { as_of: adminNow, served_at: adminNow, completeness: "complete" };
const adminUSDC = (atoms) => ({ atoms, scale: 6 });
function adminPeriod(search) {
  const deployment = search.get("deployment") ?? "production";
  const to = search.get("to") ?? adminNow;
  const from = search.get("from") ?? new Date(Date.parse(to) - 30 * 86_400_000).toISOString().replace(".000Z", "Z");
  return { from, to, deployment };
}
function adminAnswer(token, operation, search) {
  const admins = ["fixture-admin-token", "fixture-admin-empty-token", "fixture-admin-degraded-token"];
  if (!admins.includes(token)) return undefined;
  if (operation === "session") {
    return { status: 200, body: { meta: adminMeta, data: { account_id: `${token}-account`, email: "storm@example.com" } } };
  }
  const period = adminPeriod(search);
  if (Date.parse(period.from) >= Date.parse(period.to)) {
    return { status: 400, body: { title: "Activity report refused", status: 400, detail: `GetAdminOverview: execution: period from ${period.from} is not before to ${period.to}` } };
  }
  const empty = token === "fixture-admin-empty-token";
  if (token === "fixture-admin-degraded-token" && operation !== "overview") {
    return { status: 503, body: { title: "Admin unavailable", status: 503, detail: "fixture: the record is unavailable" } };
  }
  const wallet = "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM";
  switch (operation) {
    case "overview":
      return { status: 200, body: { meta: adminMeta, data: {
        period, volume: adminUSDC(empty ? "0" : "2600000"), fee_revenue: adminUSDC(empty ? "0" : "7800"), tip_cost: adminUSDC(empty ? "0" : "13500"),
        landed_legs: empty ? 0 : 4, ...(empty ? {} : { last_reconciled_at: "2026-10-27T11:58:00Z" }),
        wallets: empty ? { seen: 0, seen_and_activated: 0, activated: 0, active: 0, returning: 0 } : { seen: 2, seen_and_activated: 2, activated: 2, active: 3, returning: 2 },
        funnel: empty
          ? { requested: 0, prepared: 0, refused: 0, review_opened: 0, signature_requested: 0, signature_declined: 0, signature_failed: 0, sheet_abandoned: 0, sent: 0, landed: 0 }
          : { requested: 4, prepared: 3, refused: 1, review_opened: 1, signature_requested: 1, signature_declined: 0, signature_failed: 0, sheet_abandoned: 0, sent: 3, landed: 3 },
        refusals: empty ? [] : [{ status: 422, quotes: 1 }],
        reliability: empty ? [] : [{ landing: "sender", sent: 3, landed: 2, failed: 1, dropped: 0, unanswered: 0 }],
      } } };
    case "sources":
      return { status: 200, body: { meta: adminMeta, data: { period, sources: empty ? [] : [
        { source: "storm", seen_wallets: 1, activated_wallets: 1, active_wallets: 2, volume: adminUSDC("2200000"), fee_revenue: adminUSDC("6600") },
        { source: "unknown", seen_wallets: 1, activated_wallets: 1, active_wallets: 1, volume: adminUSDC("400000"), fee_revenue: adminUSDC("1200") },
      ] } } };
    case "wallets":
      // Two wallets, one per page, so tests/admin.spec.ts can follow the
      // cursor; any other cursor is refused as the Gateway refuses one.
      if (empty) return { status: 200, body: { meta: adminMeta, data: { deployment: period.deployment, wallets: [], total: 0 } } };
      if (!search.get("cursor")) {
        return { status: 200, body: { meta: adminMeta, data: { deployment: period.deployment, total: 2, next_cursor: "fixture-older-wallets", wallets: [
          { address: wallet, first_seen_at: "2026-10-11T09:00:00Z", source: "storm", quotes: 2, landed_legs: 2, volume: adminUSDC("1500000"), fee_revenue: adminUSDC("4500") },
        ] } } };
      }
      if (search.get("cursor") === "fixture-older-wallets") {
        return { status: 200, body: { meta: adminMeta, data: { deployment: period.deployment, total: 2, wallets: [
          { address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", first_seen_at: "2026-10-05T09:00:00Z", source: "unknown", quotes: 1, landed_legs: 0, volume: adminUSDC("0"), fee_revenue: adminUSDC("0") },
        ] } } };
      }
      return { status: 400, body: { title: "Activity report refused", status: 400, detail: "GetAdminWallets: cursor is not one this wallet list issued" } };
    case "activity":
      return { status: 200, body: { meta: adminMeta, data: { period, rows: empty ? [] : [
        { at: "2026-10-19T09:00:00Z", source: "chain", event: "landed", wallet, detail: "NVDAx" },
        { at: "2026-10-18T10:00:00Z", source: "server", event: "leg_sent", wallet, detail: "NVDAx" },
        { at: "2026-10-18T09:30:00Z", source: "client", event: "review_opened", wallet, detail: "" },
      ] } } };
    case "email-optins":
      return { status: 200, body: { meta: adminMeta, data: { period, counts: empty ? [] : [
        { live: true, page: "first_allocation", ref_code: "storm", optins: 1 },
        { live: false, page: "feedback", ref_code: "unknown", optins: 1 },
      ], recent: empty ? [] : [{ masked_address: "s***@g***.com", consented_at: "2026-10-15T09:00:00Z", page: "first_allocation", ref_code: "storm" }] } } };
    case "people":
      return adminPeople(search, empty);
    case "system":
      return { status: 200, body: { meta: adminMeta, data: empty
        ? { unanswered_legs: 0, projections: [], chain_readers: [], events: [], people: [], entries_since: "2026-10-20", entries: 0, mail: [] }
        : {
          last_reconciled_at: "2026-10-27T11:58:00Z", unanswered_legs: 1, oldest_unanswered_at: "2026-10-27T11:40:00Z", outbox_written_at: "2026-10-27T11:59:00Z",
          projections: [{ origin: "execution.outbox", advanced_at: "2026-10-27T11:59:30Z" }],
          chain_readers: [{ origin: "hall.devnet", advanced_at: "2026-10-27T09:00:00Z", last_slot: 412 }],
          events: [{ source: "chain", events: 4, newest_occurred_at: "2026-10-27T11:30:00Z", newest_received_at: "2026-10-27T11:59:30Z" }],
          people: [{ created_from: "import", people: 1 }, { created_from: "signup", people: 1 }],
          entries_since: "2026-10-20", entries: 12, newest_entry_on: "2026-10-27",
          mail: [
            { kind: "feedback", delivery: "delivered", mails: 3, newest_at: "2026-10-27T09:00:00Z", newest_delivered_at: "2026-10-27T09:00:05Z" },
            { kind: "notices", delivery: "failed", mails: 1, newest_at: "2026-10-27T10:00:00Z" },
          ],
        } } };
    default:
      if (operation === `people/${adminPersonID}`) return { status: 200, body: { meta: adminMeta, data: adminPerson } };
      if (operation.startsWith("people/")) return { status: 404, body: { title: "No such person", status: 404, detail: "GetAdminPerson: the record holds no person with this id; they may have been removed with their import batch." } };
      return undefined;
  }
}

// Delora, answered from the responses captured from its public API
// (shared/fixtures/delora). A quote is chosen by its chain and tokens; its
// amounts are scaled to the amount asked, the asked amount's word in the
// call data is replaced to match, and the route echoes the asked sender and
// receiver, so the sizing loop and the routes' checks run against real
// shapes. A receiver registered as misrouted gets the captured receiver
// back instead, as a changed upstream would answer.
const deloraDir = new URL("../../../shared/fixtures/delora/", import.meta.url);
const deloraCaptured = readdirSync(deloraDir).filter((name) => name.endsWith(".json")).map((name) => ({ name, ...JSON.parse(readFileSync(new URL(name, deloraDir), "utf8")) }));
const deloraRequests = [];
const misrouted = new Set();
// Receivers answered with the capture whose integrator had no fee wallet,
// carrying Delora's real INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED warning.
const feeSkippedFor = new Set();
let deloraTracking = "bridge_pending";
const word = (atoms) => BigInt(atoms).toString(16).padStart(64, "0");

function deloraQuote(params) {
  const match = deloraCaptured.find((entry) => {
    if (entry.status !== 200 || entry.name.includes("fee-skipped") !== feeSkippedFor.has(params.get("receiverAddress"))) return false;
    const asked = new URL(entry.request).searchParams;
    return asked.get("originChainId") === params.get("originChainId") && asked.get("originCurrency").toLowerCase() === (params.get("originCurrency") ?? "").toLowerCase() &&
      asked.get("destinationCurrency") === params.get("destinationCurrency");
  });
  if (!match) return [422, deloraCaptured.find((entry) => entry.name === "no-route.json").body];
  const body = structuredClone(match.body);
  const capturedAmount = BigInt(new URL(match.request).searchParams.get("amount"));
  const amount = BigInt(params.get("amount"));
  const scale = (atoms) => (BigInt(atoms) * amount / capturedAmount).toString();
  const input = scale(body.inputAmount);
  body.calldata.data = body.calldata.data.toLowerCase().replaceAll(word(capturedAmount), word(amount)).replaceAll(word(body.inputAmount), word(input));
  body.inputAmount = input;
  body.outputAmount = scale(body.outputAmount);
  body.minOutputAmount = scale(body.minOutputAmount);
  if (!misrouted.has(params.get("receiverAddress"))) {
    body.executionRoute.senderAddress = params.get("senderAddress");
    body.executionRoute.receiverAddress = params.get("receiverAddress");
  }
  return [200, body];
}

// Solana mainnet balances for owners a test registered; any other owner,
// and any other method, is answered as before this existed, with a 404.
const mainnetBalances = new Map();

function mainnetRpc(request, response) {
  let raw = "";
  request.on("data", (chunk) => { raw += chunk; });
  request.on("end", () => {
    const { id, method, params } = JSON.parse(raw);
    const held = mainnetBalances.get(params?.[0]);
    if (!held || (method !== "getBalance" && method !== "getTokenAccountsByOwner")) {
      writeJson(response, 404, { title: "Fixture route absent", detail: "/mainnet-rpc " + method, status: 404 });
      return;
    }
    if (method === "getBalance") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":{"context":{"slot":1},"value":${held.lamports}}}`);
      return;
    }
    writeJson(response, 200, { jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: [{ pubkey: "Fixture1111111111111111111111111111111111111", account: { data: { parsed: { info: { tokenAmount: { amount: held.usdc } } } } } }] } });
  });
}

// The Fund step's source balances (src/lib/fund/sources.ts), read through
// FUND_EVM_RPC_OVERRIDE as /evm/<chain>: a JSON-RPC batch of eth_getBalance
// and balanceOf calls, answered from what a test registered for that chain
// and address, or one eth_estimateGas. An unregistered address holds
// nothing; a chain registered as down answers HTTP 503, as a public endpoint
// out of service would; a chain registered as refusing answers every
// estimate with that reason, as a node does for a call that would revert.
// A quantity with a leading zero is refused as an invalid parameter, as a
// strict node or wallet may.
const evmBalances = new Map();
const evmDown = new Set();
const evmRefusals = new Map();

function evmAnswer(chain, { id, method, params }) {
  if (method === "eth_estimateGas") {
    if (/^0x(0[0-9a-fA-F]|$)/.test(params[0].value ?? "0x0")) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Missing or invalid parameters." } };
    const refusal = evmRefusals.get(chain);
    return refusal ? { jsonrpc: "2.0", id, error: { code: 3, message: refusal } } : { jsonrpc: "2.0", id, result: "0x5208" };
  }
  const address = (method === "eth_getBalance" ? params[0] : "0x" + params[0].data.slice(-40)).toLowerCase();
  const held = evmBalances.get(`${chain}:${address}`) ?? { native: "0", tokens: {} };
  const atoms = method === "eth_getBalance" ? held.native : held.tokens[params[0].to.toLowerCase()] ?? "0";
  return { jsonrpc: "2.0", id, result: "0x" + BigInt(atoms).toString(16) };
}

function evmRpc(chain, request, response) {
  readJson(request, (calls) => {
    if (evmDown.has(chain)) {
      writeJson(response, 503, { error: "fixture: this chain's endpoint is down" });
      return;
    }
    writeJson(response, 200, Array.isArray(calls) ? calls.map((call) => evmAnswer(chain, call)) : evmAnswer(chain, calls));
  });
}

// BASE_RPC_URL as /base-rpc: Base mainnet for the Base stocks page. Every
// B20 call answers a plain stock (nothing paused, no cap, multiplier 1,
// policy 5) unless a test registered an override for that token; a token
// registered as failing answers its calls with a node error.
const b20Overrides = new Map();
const B20_DEFAULTS = { name: "Fixture Stock", decimals: 8, totalSupply: "100000000000", supplyCap: ((1n << 128n) - 1n).toString(), uiMultiplier: "1000000000000000000", newUIMultiplier: "1000000000000000000", effectiveAt: "0", paused: [], policy: "5" };
const B20_SELECTORS = { "0x06fdde03": "name", "0x313ce567": "decimals", "0x18160ddd": "totalSupply", "0x8f770ad0": "supplyCap", "0xa60bf13d": "uiMultiplier", "0xdc767007": "newUIMultiplier", "0x97a4064f": "effectiveAt", "0xbc61e733": "isPaused", "0xdb3de624": "policyId" };
const abiString = (text) => { const bytes = Buffer.from(text, "utf8"); return "0x" + word(32) + word(bytes.length) + bytes.toString("hex").padEnd(Math.ceil(bytes.length / 32) * 64, "0"); };

function b20Answer({ id, method, params }) {
  if (method === "eth_getBlockByNumber") return { jsonrpc: "2.0", id, result: { number: "0x424f0a3", timestamp: "0x" + Math.floor(Date.parse("2026-12-12T17:00:00Z") / 1000).toString(16) } };
  const { to, data } = params[0];
  const stock = { ...B20_DEFAULTS, ...b20Overrides.get(to.toLowerCase()) };
  if (stock.fails) return { jsonrpc: "2.0", id, error: { code: -32000, message: stock.fails } };
  const call = B20_SELECTORS[data.slice(0, 10)];
  if (call === "name") return { jsonrpc: "2.0", id, result: abiString(stock.name) };
  if (call === "isPaused") return { jsonrpc: "2.0", id, result: "0x" + word(stock.paused.includes(Number(BigInt("0x" + data.slice(10)))) ? 1 : 0) };
  if (call === "policyId") return { jsonrpc: "2.0", id, result: "0x" + word(stock.policy) };
  if (call) return { jsonrpc: "2.0", id, result: "0x" + word(stock[call]) };
  return { jsonrpc: "2.0", id, error: { code: 3, message: "execution reverted" } };
}

function readJson(request, then) {
  let raw = "";
  request.on("data", (chunk) => { raw += chunk; });
  request.on("end", () => then(JSON.parse(raw || "{}")));
}

// Two people, one per page: an imported lead and one who signed in. The
// filters reach the fixture so tests/admin.spec.ts can see them arrive.
const adminPersonID = "5ea71e7a-0102-0304-0506-0708090a0b0c";
const adminLead = {
  id: adminPersonID, kind: "person", display_name: "Fake Person lead-1", stage: "lead", outreach_status: "not_contacted", created_from: "import",
  imported_tier: "P1", imported_score: 61, x_handle: "fakeone", wallets: 0, verified: false, created_at: "2026-10-29T09:00:00Z", updated_at: "2026-10-29T09:00:00Z",
};
const adminSignup = {
  id: "0b1e55ed-0000-4000-8000-000000000002", kind: "person", display_name: "acct-1", stage: "connected", outreach_status: "not_contacted", created_from: "signup",
  x_handle: "", wallets: 1, verified: true, created_at: "2026-10-20T09:00:00Z", updated_at: "2026-10-21T09:00:00Z",
};
function adminPeople(search, empty) {
  const stages = empty ? [] : [{ stage: "connected", people: 1 }, { stage: "lead", people: 1 }];
  if (empty) return { status: 200, body: { meta: adminMeta, data: { people: [], total: 0, stages } } };
  if (search.get("stage") === "advocate") {
    return { status: 400, body: { title: "Admin read refused", status: 400, detail: "GetAdminPeople: fixture: no advocates are answered" } };
  }
  if (search.get("q") === "fakeone" || search.get("created_from") === "import") {
    return { status: 200, body: { meta: adminMeta, data: { people: [adminLead], total: 1, stages } } };
  }
  if (search.get("cursor") === "fixture-older-people") {
    return { status: 200, body: { meta: adminMeta, data: { people: [adminSignup], total: 2, stages } } };
  }
  return { status: 200, body: { meta: adminMeta, data: { people: [adminLead], total: 2, stages, next_cursor: "fixture-older-people" } } };
}
const adminPerson = {
  person: adminLead,
  imported: { batch: "seametry-leads-2026-10-29", lawful_basis: "legitimate_interest", lawful_basis_note: "assessment of 2026-10-31", tier: "P1", fit: 20, signal: 18, reach: 15, engagement: 8, score: 61, detail: { org: "Frontier", segment: "Payments" } },
  identities: [
    { kind: "x", value: "fakeone", provenance: "import", verified: false, first_seen_at: "2026-10-29T09:00:00Z", last_seen_at: "2026-10-29T09:00:00Z" },
    { kind: "wallet", value: "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM", provenance: "account_token", verified: true, first_seen_at: "2026-10-30T09:00:00Z", last_seen_at: "2026-10-31T09:00:00Z" },
  ],
  timeline: [
    { type: "leg.landed", source: "chain", origin: "execution.outbox", wallet: "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM", deployment: "production", occurred_at: "2026-10-31T10:00:00Z", properties: { symbol: "NVDAx", outcome: "landed" } },
    { type: "review.opened", source: "client", origin: "execution.outbox", wallet: "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM", deployment: "production", occurred_at: "2026-10-31T09:58:00Z", properties: {} },
    { type: "lead.imported", source: "import", origin: "growth.people", occurred_at: "2026-10-29T09:00:00Z", properties: { batch: "seametry-leads-2026-10-29" } },
  ],
};

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1:3846");
  const path = url.pathname;
  if (path === "/devnet-rpc") {
    devnetRpc(request, response);
    return;
  }
  if (path === "/mainnet-rpc") {
    mainnetRpc(request, response);
    return;
  }
  if (path === "/fixture/mainnet-balance" && request.method === "POST") {
    readJson(request, ({ owner, usdc = "0", lamports = "0" }) => { mainnetBalances.set(owner, { usdc, lamports }); writeJson(response, 200, { owner, usdc, lamports }); });
    return;
  }
  if (path.startsWith("/evm/") && request.method === "POST") {
    evmRpc(path.slice("/evm/".length), request, response);
    return;
  }
  if (path === "/fixture/evm-balance" && request.method === "POST") {
    readJson(request, ({ chain, address, native = "0", tokens = {} }) => {
      evmBalances.set(`${chain}:${address.toLowerCase()}`, { native, tokens: Object.fromEntries(Object.entries(tokens).map(([token, atoms]) => [token.toLowerCase(), atoms])) });
      writeJson(response, 200, { chain, address });
    });
    return;
  }
  if (path === "/base-rpc" && request.method === "POST") {
    readJson(request, (calls) => writeJson(response, 200, Array.isArray(calls) ? calls.map(b20Answer) : b20Answer(calls)));
    return;
  }
  if (path === "/fixture/b20" && request.method === "POST") {
    readJson(request, ({ address, ...stock }) => { if (Object.keys(stock).length) b20Overrides.set(address.toLowerCase(), stock); else b20Overrides.delete(address.toLowerCase()); writeJson(response, 200, { address }); });
    return;
  }
  if (path === "/fixture/evm-refuse" && request.method === "POST") {
    readJson(request, ({ chain, reason }) => { if (reason) evmRefusals.set(chain, reason); else evmRefusals.delete(chain); writeJson(response, 200, { chain, reason }); });
    return;
  }
  if (path === "/fixture/evm-down" && request.method === "POST") {
    readJson(request, ({ chain, down = true }) => { if (down) evmDown.add(chain); else evmDown.delete(chain); writeJson(response, 200, { chain, down }); });
    return;
  }
  if (path === "/fixture/delora-misroute" && request.method === "POST") {
    readJson(request, ({ receiver }) => { misrouted.add(receiver); writeJson(response, 200, { receiver }); });
    return;
  }
  if (path === "/fixture/delora-fee-skipped" && request.method === "POST") {
    readJson(request, ({ receiver }) => { feeSkippedFor.add(receiver); writeJson(response, 200, { receiver }); });
    return;
  }
  if (path === "/fixture/delora-tracking" && request.method === "POST") {
    readJson(request, ({ status }) => { deloraTracking = status; writeJson(response, 200, { status }); });
    return;
  }
  if (path === "/fixture/delora-requests") {
    writeJson(response, 200, deloraRequests);
    return;
  }
  if (path.startsWith("/delora/")) {
    deloraRequests.push({ path, query: Object.fromEntries(url.searchParams), apiKey: request.headers["x-api-key"] ?? null });
    if (path === "/delora/v1/chains") {
      writeJson(response, 200, deloraCaptured.find((entry) => entry.name === "chains.json").body);
    } else if (path === "/delora/v1/quotes") {
      const [status, body] = deloraQuote(url.searchParams);
      writeJson(response, status, body);
    } else if (/^\/delora\/v1\/transactions\/0x[0-9a-f]{64}\/status$/.test(path)) {
      // Shaped from the lightweight status example in Delora's docs
      // (docs.delora.build/examples/transaction-flow/track-a-submitted-transaction):
      // a capture needs a key, and none is used here.
      const sourceTxHash = path.split("/")[4];
      writeJson(response, 200, { id: "fixture", transactionId: null, sourceTxHash, destTxHash: null, status: deloraTracking, substatus: null, statusSource: "analytics", updatedAt: observedAt });
    } else {
      writeJson(response, 404, { statusCode: 404, code: "NOT_FOUND", message: path });
    }
    return;
  }
  if (path === "/jupiter/arrivals") {
    writeJson(response, 200, quoteArrivals);
    return;
  }
  // Execution's activity record, as the Gateway answers it: every report is
  // kept with the secret it carried, so a test reads back exactly what the
  // web routes sent.
  if (path.startsWith("/v1/internal/") && request.method === "POST") {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      const parsed = JSON.parse(body);
      activityReports.push({ kind: path.slice("/v1/internal/".length).replace(/^activity\//, ""), secret: request.headers["x-seametry-service-secret"] ?? null, body: parsed });
      // A Gateway from before field-and-code refusals echoed the address it
      // refused; tests/email-optin.spec.ts checks the web route never does.
      if (path === "/v1/internal/email-optins" && String(parsed.address).includes("gateway-refuses")) {
        writeJson(response, 400, { title: "Email opt-in refused", status: 400, detail: `RecordEmailOptIn: address "${parsed.address}" is not one plain email address` });
      } else if (path === "/v1/internal/email-optins") {
        writeJson(response, 202, { data: { unsubscribe_token: `fixture-token-${activityReports.length}` } });
      } else if (path === "/v1/internal/email-optins/unsubscribe" && parsed.token === "fixture-used-token") {
        writeJson(response, 404, { title: "Unsubscribe link not recognised", status: 404, detail: "WithdrawEmailOptIn: fixture" });
      } else if (path !== "/v1/internal/feedback") {
        response.writeHead(204);
        response.end();
      } else if (String(parsed.message).includes("fixture: the gateway fails")) {
        writeJson(response, 500, { title: "Feedback not stored", status: 500, detail: "ReceiveFeedback: fixture failure" });
      } else {
        writeJson(response, 202, { data: { id: "5f0c2f5e-7a1d-4c2b-9b8e-1d2c3b4a5f60" } });
      }
    });
    return;
  }
  if (path === "/fixture/activity") {
    writeJson(response, 200, activityReports);
    return;
  }
  if (path === "/jupiter/quote") {
    quoteArrivals.push(Date.now());
    const outputMint = url.searchParams.get("outputMint");
    if (!rateLimited.has(outputMint)) {
      rateLimited.add(outputMint);
      response.writeHead(429, { "Content-Type": "application/json", "Retry-After": "0" });
      response.end(JSON.stringify({ code: 429, message: "[API Gateway] Too many requests" }));
      return;
    }
    const outAmount = recordedQuotes[symbolOf.get(outputMint)];
    if (!outAmount) {
      writeJson(response, 400, { error: "No routes found", errorCode: "NO_ROUTES_FOUND" });
      return;
    }
    writeJson(response, 200, {
      inAmount: url.searchParams.get("amount"),
      outAmount,
      otherAmountThreshold: outAmount,
      contextSlot: 400000000,
      routePlan: [{ swapInfo: { label: "Fixture" } }],
    });
    return;
  }
  // The auth service as the web proxy reaches it through Caddy, which
  // compresses (server/deploy/Caddyfile), plus a header that Connection marks
  // hop-by-hop. tests/auth-proxy.spec.ts reads it back through the proxy.
  // Answers with the headers the account proxy forwarded, so
  // tests/auth-proxy.spec.ts can check its allowlist from the far side.
  if (path === "/api/auth/fixture-echo-headers") {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => writeJson(response, 200, { headers: request.headers, body: Buffer.concat(chunks).toString("utf8") }));
    return;
  }
  if (path === "/api/auth/get-session") {
    const body = gzipSync(JSON.stringify({ session: null, served_by: "fixture" }));
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Content-Encoding": "gzip",
      "Content-Length": String(body.length),
      Connection: "keep-alive, X-Fixture-Hop",
      "X-Fixture-Hop": "upstream connection only",
      "Set-Cookie": ["fixture-a=1; Path=/; HttpOnly", "fixture-b=2; Path=/; HttpOnly"],
    });
    response.end(body);
    return;
  }
  // The account authority's token exchange and the Gateway's admin gate, for
  // tests/admin.spec.ts. The session cookie names which account is signed
  // in; the Gateway side admits only the admin tokens, and answers every
  // other caller as a missing path, as AdminGate does.
  if (path === "/api/auth/token") {
    const session = /better-auth\.session_token=([a-z-]+)/.exec(request.headers.cookie ?? "")?.[1];
    const token = { "fixture-admin": "fixture-admin-token", "fixture-admin-empty": "fixture-admin-empty-token", "fixture-admin-degraded": "fixture-admin-degraded-token", "fixture-member": "fixture-member-token" }[session ?? ""];
    if (!token) writeJson(response, 401, { message: "fixture: no session" });
    else writeJson(response, 200, { token });
    return;
  }
  if (path.startsWith("/v1/admin/")) {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    const answer = adminAnswer(token, path.slice("/v1/admin/".length), url.searchParams);
    if (!answer) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("404 page not found\n");
    } else {
      writeJson(response, answer.status, answer.body);
    }
    return;
  }
  if (path === "/health") {
    writeJson(response, 200, { state: "fixture" });
    return;
  }
  if (path === "/v1/instruments") {
    writeJson(response, 200, { data: [], meta });
    return;
  }
  if (path === "/v1/alloys") {
    writeJson(response, 200, { data: [alloy], meta: alloyMeta });
    return;
  }
  if (path === `/v1/alloys/${alloyAddress}`) {
    writeJson(response, 200, { data: alloy, meta: alloyMeta });
    return;
  }
  if (path === `/v1/alloys/${metadataAlloyAddress}`) {
    writeJson(response, 200, { data: metadataAlloy, meta: alloyMeta });
    return;
  }
  if (path === `/v1/alloys/${alloyAddress}/strike-cost` || path === `/v1/alloys/${alloyAddress}/melt-proceeds`) {
    const shareAtoms = BigInt(new URL(request.url, "http://fixture").searchParams.get("shares") ?? "1000000");
    const scaled = {
      shares: shareAtoms.toString(),
      legs: terms.legs.map((leg) => ({ ...leg, amount: { ...leg.amount, atoms: (BigInt(leg.amount.atoms) * shareAtoms / 1000000n).toString() } })),
    };
    writeJson(response, 200, { data: scaled, meta: alloyMeta });
    return;
  }

  const match = path.match(/^\/v1\/instruments\/([^/]+)(?:\/(admissibility|depth))?$/);
  if (!match) {
    writeJson(response, 404, { title: "Fixture route absent", detail: path, status: 404 });
    return;
  }

  const mint = decodeURIComponent(match[1]);
  if (match[2] === "admissibility") {
    writeJson(response, 200, {
      data: {
        decision: "BLOCK",
        reasons: [{ code: "UNKNOWN_EXTENSION", severity: "BLOCK", fact: "Extension 91 is not decoded." }],
        policy_version: "policy-2026.09.2",
        input_digest: "047d10ac031522499c5743457489566932288415e96009e380b2fb18a981e109",
      },
      meta,
    });
    return;
  }
  if (match[2] === "depth") {
    writeJson(response, 200, { data: { points: [], reference_index: -1 }, meta });
    return;
  }
  writeJson(response, 200, {
    data: {
      mint,
      symbol: "FIXTURE",
      grade: "Ungraded",
      prerogatives: [],
      unknown_extensions: [91],
      capture: { slot: "371991204", commitment: "confirmed", captured_at: observedAt },
    },
    meta,
  });
});

server.listen(3846, "127.0.0.1");

function close() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", close);
process.on("SIGTERM", close);
