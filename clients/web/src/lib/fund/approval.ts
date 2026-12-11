import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// A Fund step quote travels to the browser and back as a token this server
// signed, as an Allocation leg's does (lib/allocation/approval.ts), binding
// every term the holder saw to the exact call they are asked to send. It is
// signed with the same secret under its own domain and prefix, so neither
// token can be passed off as the other.

export type FundTerms = {
  purpose: "settlement" | "gas";
  fundingId: string;
  /** The connected Solana wallet the funding is for. */
  wallet: string;
  sourceChain: string;
  sourceAddress: string;
  sourceToken: string;
  destToken: string;
  amount: string;
  minOut: string;
  outScale: number;
  adapter: string;
  /** SHA-256 of the call's target, value and data (calldataDigest). */
  calldataSha256: string;
  integratorFeeBps: number;
  /** The wallet's balance of destToken when quoted; arrival is the rise from it. */
  baseline: string;
  expiresAt: string;
};

const PREFIX = "fund1";
const DOMAIN = "seametry-fund-v1\n";

function canonical(t: FundTerms): string {
  return JSON.stringify([t.purpose, t.fundingId, t.wallet, t.sourceChain, t.sourceAddress, t.sourceToken, t.destToken, t.amount, t.minOut,
    t.outScale, t.adapter, t.calldataSha256, t.integratorFeeBps, t.baseline, t.expiresAt]);
}

function mac(secret: string, body: string): Buffer {
  return createHmac("sha256", secret).update(DOMAIN + body).digest();
}

export function calldataDigest(call: { to: string; value: string; data: string }): string {
  return createHash("sha256").update(`${call.to.toLowerCase()}\n${call.value.toLowerCase()}\n${call.data.toLowerCase()}`).digest("hex");
}

export function signFundApproval(terms: FundTerms, secret: string): string {
  const body = canonical(terms);
  return `${PREFIX}.${Buffer.from(body).toString("base64url")}.${mac(secret, body).toString("base64url")}`;
}

/**
 * The terms a fund token carries, if this server signed it. Expiry is not
 * checked here: a holder reporting a hash or asking after a funding already
 * sent must be heard however long the bridge took, and only the quote
 * route's signing window (fundApprovalExpired) depends on it.
 */
export function openFundApproval(token: string, secret: string): { terms: FundTerms } | { refused: string } {
  const [prefix, encoded, signature, extra] = token.split(".");
  if (prefix !== PREFIX || !encoded || !signature || extra !== undefined) return { refused: "That is not a funding approval this server issues. Get a fresh quote." };
  const body = Buffer.from(encoded, "base64url").toString();
  const expected = mac(secret, body);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { refused: "The funding approval was not issued by this server, or was changed after it was. Get a fresh quote." };
  }
  const v = JSON.parse(body) as unknown[];
  const [purpose, fundingId, wallet, sourceChain, sourceAddress, sourceToken, destToken, amount, minOut, outScale, adapter, calldataSha256, integratorFeeBps, baseline, expiresAt] = v;
  if (purpose !== "settlement" && purpose !== "gas") return { refused: "The funding approval names no recognised purpose. Get a fresh quote." };
  return {
    terms: {
      purpose, fundingId: String(fundingId), wallet: String(wallet), sourceChain: String(sourceChain), sourceAddress: String(sourceAddress),
      sourceToken: String(sourceToken), destToken: String(destToken), amount: String(amount), minOut: String(minOut), outScale: Number(outScale),
      adapter: String(adapter), calldataSha256: String(calldataSha256), integratorFeeBps: Number(integratorFeeBps), baseline: String(baseline), expiresAt: String(expiresAt),
    },
  };
}

export function fundApprovalExpired(terms: FundTerms, now: Date): boolean {
  return now.getTime() > Date.parse(terms.expiresAt);
}
