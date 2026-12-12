import { defineConfig } from "@playwright/test";

// A real browser, not an assumption: docs/prd/EXPLORER.md section 8 requires
// the Content-Security-Policy in next.config.ts to hold, and Next's own docs
// do not say whether experimental.sri alone satisfies script-src 'self' for
// the inline hydration script every App Router page emits. This starts the
// production build and checks every route against the real policy.
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3847",
  },
  webServer: [
    {
      command: "node tests/terminal-api-fixture.mjs",
      url: "http://127.0.0.1:3846/health",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "npm run build && npm run start -- -p 3847",
      url: "http://localhost:3847",
      reuseExistingServer: false,
      timeout: 120_000,
      // Jupiter is the fixture too: a placeholder key so Compose quotes,
      // answered offline by tests/terminal-api-fixture.mjs. Values set here
      // win over .env.local, so a local run and CI quote identically.
      // The devnet signing secrets are blanked: a founding route whose guard
      // regressed reached .env.local's funder in a local run on 5 October 2026
      // and spent devnet SOL. With them empty no test can sign or spend.
      env: {
        SEAMETRY_API_URL: "http://127.0.0.1:3846",
        // Sign-in is configured, so the connect modal offers it; the fixture
        // answers the auth routes no test answers itself.
        SEAMETRY_AUTH_ORIGIN: "http://127.0.0.1:3846",
        JUPITER_API_URL: "http://127.0.0.1:3846/jupiter",
        JUPITER_API_KEY: "fixture",
        MAINNET_RPC_URL: "http://127.0.0.1:3846/mainnet-rpc",
        // The Key reads the Hall's upgrade authority live; the fixture answers
        // in the loader's byte layout so no test depends on public devnet.
        HALL_DEVNET_RPC_URL: "http://127.0.0.1:3846/devnet-rpc",
        ALLOCATION_APPROVAL_SECRET: "fixture-only-not-a-production-secret-00000000",
        ALLOCATION_FEE_WALLET: "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d",
        ALLOCATION_BLOCKED_COUNTRIES: "US,GB",
        ALLOCATION_ASSUME_COUNTRY: "NG",
        ACTIVITY_INGEST_SECRET: "fixture-activity-secret",
        // The Fund step reaches Delora's captured answers in the fixture; the
        // key is a placeholder no Delora server would accept.
        DELORA_API_URL: "http://127.0.0.1:3846/delora",
        // Source balances are read from the fixture, never a chain's public RPC.
        FUND_EVM_RPC_OVERRIDE: "http://127.0.0.1:3846/evm",
        BASE_RPC_URL: "http://127.0.0.1:3846/base-rpc",
        DELORA_API_KEY: "fixture-delora-key-not-real",
        DELORA_INTEGRATOR: "seametry-fixture",
        FUNDING_MAX_ATOMS: "500000000",
        HELIUS_SENDER_URL: "",
        HALL_DEMO_FUNDER_SECRET_KEY: "",
        HALL_DEMO_ISSUER_SEED: "",
      },
    },
  ],
});
