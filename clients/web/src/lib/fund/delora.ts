import "server-only";

import { slidingWindow } from "@/lib/request-window";
import type { FundConfig } from "./config";
import { parseQuote, type DeloraQuote } from "./validate";

// The only code that holds DELORA_API_KEY. Delora allows a key 200 requests
// a minute shared by every holder (docs.delora.build/api-reference/
// rate-limits), so requests leave at most 150 a minute from one instance,
// and the chain list is cached.

const depart = slidingWindow(150, 60_000);
const TIMEOUT_MS = 5_000;

async function get(config: FundConfig, path: string, params?: URLSearchParams): Promise<{ status: number; body: unknown }> {
  const wait = depart(Date.now()) - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  const response = await fetch(`${config.apiUrl}${path}${params ? `?${params}` : ""}`, {
    headers: { "x-api-key": config.apiKey, accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = { code: `HTTP_${response.status}`, message: text.slice(0, 200) };
  }
  return { status: response.status, body };
}

export type QuoteRequest = {
  sender: string;
  receiver: string;
  originChainId: number;
  destinationChainId: number;
  originCurrency: string;
  destinationCurrency: string;
  amount: bigint;
  /** A fraction, as Delora takes it. */
  slippage: string;
};

export async function deloraQuote(config: FundConfig, request: QuoteRequest): Promise<DeloraQuote | { refused: string }> {
  const params = new URLSearchParams({
    senderAddress: request.sender,
    receiverAddress: request.receiver,
    originChainId: String(request.originChainId),
    destinationChainId: String(request.destinationChainId),
    originCurrency: request.originCurrency,
    destinationCurrency: request.destinationCurrency,
    amount: request.amount.toString(),
    integrator: config.integrator,
    slippage: request.slippage,
  });
  if (config.feeBps > 0) params.set("fee", config.fee);
  try {
    const { status, body } = await get(config, "/v1/quotes", params);
    if (status !== 200) {
      const { code, message } = (body ?? {}) as { code?: string; message?: string };
      return { refused: status === 422 ? "No route can fund this from that chain and token right now. Try another source or a different amount." : `Delora answered ${status} ${code ?? ""}: ${message ?? "no message"}` };
    }
    const parsed = parseQuote(body);
    // The USD prices and fee lines are only for the Fees line, so they are
    // carried unparsed; totalFundingCost reads them and treats a missing or
    // odd value as absent.
    if ("refused" in parsed) return parsed;
    const raw = body as Record<string, unknown>;
    return { ...parsed, usd: raw.usd, fees: raw.fees };
  } catch (error) {
    return { refused: `Delora could not be reached: ${error instanceof Error ? error.message : String(error)}` };
  }
}

let chains: { body: unknown; at: number } | undefined;

/** Delora's chain list, cached for five minutes. */
export async function deloraChains(config: FundConfig): Promise<unknown> {
  if (chains && Date.now() - chains.at < 300_000) return chains.body;
  const { status, body } = await get(config, "/v1/chains");
  if (status !== 200) throw new Error(`Delora's chain list answered ${status}.`);
  chains = { body, at: Date.now() };
  return body;
}

export type TrackingStatus = { status: string; destTxHash?: string } | { pending: "not_yet_available" | "rate_limited" | "unavailable" };

/** Delora's tracking word for a source hash. A 404 just after sending is ingestion lag, per its docs. */
export async function deloraStatus(config: FundConfig, sourceTxHash: string): Promise<TrackingStatus> {
  try {
    const { status, body } = await get(config, `/v1/transactions/${encodeURIComponent(sourceTxHash)}/status`);
    if (status === 404) return { pending: "not_yet_available" };
    if (status === 429) return { pending: "rate_limited" };
    if (status !== 200) return { pending: "unavailable" };
    const answer = body as { status?: unknown; destTxHash?: unknown };
    if (typeof answer.status !== "string") return { pending: "unavailable" };
    return { status: answer.status.slice(0, 40), ...(typeof answer.destTxHash === "string" ? { destTxHash: answer.destTxHash.slice(0, 100) } : {}) };
  } catch {
    return { pending: "unavailable" };
  }
}
