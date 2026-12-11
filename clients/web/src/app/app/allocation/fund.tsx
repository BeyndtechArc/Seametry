"use client";

import { useEffect, useRef, useState } from "react";
import { ContinueAction, QuietAction } from "@seametry/ui";
import { Id } from "@seametry/ui/id";
import { Field } from "@seametry/ui";
import { ModalSheet } from "@seametry/ui/modal-sheet";
import { formatAmount } from "@/lib/amount";
import { FUND_SOURCES } from "@/lib/chains/registry";
import { arrivalTarget, type ArrivalAsset } from "@/lib/fund/arrival";
import { formatPercentHundredths, type FundingCost } from "@/lib/fund/cost";
import { vendorCheckDue } from "@/lib/fund/state";
import { funnel } from "@/lib/funnel";
import type { Shortfall } from "@/lib/refusal";
import { BALANCES_CHANGED } from "@/lib/wallet/balances-changed";
import { allowance, approve, confirmed, declined, discoverEvmWallets, requestAccount, send, switchToChain, type EvmWallet } from "@/lib/wallet/evm-wallet";
import styles from "./allocation.module.css";

// The Fund step (docs/decisions/2026-12-10-fund-step-and-delora.md): cover a
// purchase's measured shortfall from an EVM wallet, routed by Delora into
// the connected Solana wallet. The holder's EVM wallet signs and sends;
// Seametry quotes, checks and watches, and never holds the funds.
//
// Two ways in, one step. From the 402 shortfall dialog the target is what the
// purchase measured as missing, and arrival offers "Continue to buy". From the
// order sheet's "Fund wallet" there is no purchase: the holder chooses USDC or
// SOL and types the amount to arrive, and arrival offers to close.

type FundQuote = {
  fundingId: string;
  approval: string;
  expiresAt: string;
  purpose: "settlement" | "gas";
  source: { chain: string; name: string; evmChainId: number; explorerTx: string; token: { symbol: string; address: string; decimals: number }; address: string };
  dest: { symbol: string; decimals: number; wallet: string };
  amount: string;
  expectedOut: string;
  minOut: string;
  adapter: string;
  estimatedTimeSec?: number;
  feeBps: number;
  cost?: FundingCost;
  spender: string;
  call: { to: string; value: string; data: string };
  bridgeScan?: string;
};

type Stage =
  | { at: "choose" }
  | { at: "quoting" }
  | { at: "quoted"; quote: FundQuote }
  | { at: "signing"; quote: FundQuote; doing: string }
  | { at: "sent"; quote: FundQuote; hash: string; state: string; balance?: string }
  | { at: "arrived"; quote: FundQuote; hash: string; arrived: string }
  | { at: "stopped"; reason: string; sent?: { quote: FundQuote; hash: string } };

const POLL_MS = 15_000;
/** How long the page watches before saying it has not seen the funds; the server keeps watching for a day. */
const WATCH_MS = 30 * 60_000;

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? `${path} answered ${response.status}`);
  return payload as T;
}

const sources = FUND_SOURCES.flatMap((chain) => chain.tokens.map((token) => ({ chain, token, key: `${chain.key}:${token.address}` })));

/**
 * One line for every cost of the funding: Delora's fee, the bridge's costs and
 * Seametry's funding fee, as the value sent minus the value expected to arrive.
 */
function feesLine(cost: FundingCost | undefined): string {
  if (!cost || cost.basis === "unknown") return "Not stated in this quote";
  const amount = `${formatAmount(cost.atoms, cost.scale)} ${cost.symbol}`;
  return cost.percentHundredths === undefined ? amount : `${amount} (${formatPercentHundredths(cost.percentHundredths)})`;
}

function stateWords(state: string): string {
  switch (state) {
    case "refund_pending": return "Delora reports the bridge is refunding this transfer. Nothing has arrived in your Solana wallet.";
    case "refunded": return "Delora reports this transfer was refunded to the wallet it came from. Nothing arrived in your Solana wallet.";
    case "failed": return "Delora reports the bridge failed this transfer. Nothing has arrived in your Solana wallet; check the bridge tracker below.";
    default: return "Sent. Waiting for it to arrive in your Solana wallet.";
  }
}

export type FundEntry = { from: "shortfall"; shortfall: Shortfall } | { from: "standalone" };

export function FundStep({ wallet, entry, onArrived, onClose }: { wallet: string; entry: FundEntry; onArrived: () => void; onClose?: () => void }) {
  const standalone = entry.from === "standalone";
  // The standalone dialog opens straight onto the step; the 402 dialog keeps
  // its own words and "Adjust amount", so the step waits behind a button.
  const [open, setOpen] = useState(standalone);
  const [asset, setAsset] = useState<ArrivalAsset>("USDC");
  const [typed, setTyped] = useState("");
  const [amountProblem, setAmountProblem] = useState<string>();
  // The target the current quote was sized to, so a requote after the quote
  // lapsed asks for the same arrival even if the field was edited since.
  const quotedTarget = useRef<string | undefined>(undefined);
  const [wallets, setWallets] = useState<EvmWallet[]>();
  const [evm, setEvm] = useState<{ wallet: EvmWallet; address: string }>();
  const [source, setSource] = useState(sources[0]?.key);
  const [stage, setStage] = useState<Stage>({ at: "choose" });
  const watching = useRef<{ stop: boolean }>({ stop: false });
  const arrives: ArrivalAsset = entry.from === "shortfall" ? entry.shortfall.asset : asset;
  const purpose = arrives === "SOL" ? "gas" : "settlement";
  const destScale = arrives === "SOL" ? 9 : 6;

  const target = (): string | undefined => {
    if (entry.from === "shortfall") return entry.shortfall.atoms;
    const parsed = arrivalTarget(typed, asset);
    if ("refused" in parsed) {
      setAmountProblem(parsed.refused);
      return undefined;
    }
    setAmountProblem(undefined);
    return parsed.atoms;
  };

  useEffect(() => () => { watching.current.stop = true; }, []);

  const start = async () => {
    setOpen(true);
    funnel("fund_opened", { wallet });
    setWallets(await discoverEvmWallets());
  };

  useEffect(() => {
    // Opening the standalone dialog is opening the Fund step.
    if (!standalone) return;
    funnel("fund_opened", { wallet });
    void discoverEvmWallets().then(setWallets);
    // The dialog mounts a fresh step each time it opens, so this runs once
    // per opening unless the connected wallet itself changes.
  }, [standalone, wallet]);

  const connect = async (choice: EvmWallet) => {
    try {
      setEvm({ wallet: choice, address: await requestAccount(choice.provider) });
    } catch (error) {
      setStage({ at: "stopped", reason: declined(error) ? "The wallet connection was declined. Nothing was sent." : `The wallet did not connect: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  const fetchQuote = async (targetAtoms: string): Promise<FundQuote> => {
    const picked = sources.find((entry) => entry.key === source)!;
    return postJson<FundQuote>("/api/fund/quote", {
      wallet, purpose, sourceChain: picked.chain.key, sourceToken: picked.token.address, sourceAddress: evm!.address, targetAtoms,
    });
  };

  const quote = async () => {
    if (!evm) return;
    const targetAtoms = target();
    if (targetAtoms === undefined) return;
    quotedTarget.current = targetAtoms;
    setStage({ at: "quoting" });
    await requestQuote(targetAtoms);
  };

  const requestQuote = async (targetAtoms: string) => {
    try {
      const fresh = await fetchQuote(targetAtoms);
      setStage({ at: "quoted", quote: fresh });
      funnel("fund_quote_shown", { wallet, quoteId: fresh.fundingId });
    } catch (error) {
      setStage({ at: "stopped", reason: `No quote: ${error instanceof Error ? error.message : String(error)} Nothing was sent.` });
    }
  };

  const watch = async (quote: FundQuote, hash: string) => {
    const sentAt = Date.now();
    let lastChecked: number | undefined;
    watching.current = { stop: false };
    const token = watching.current;
    while (!token.stop && Date.now() - sentAt < WATCH_MS) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (token.stop) return;
      const askVendor = vendorCheckDue({ sentAt, lastCheckedAt: lastChecked, now: Date.now() });
      if (askVendor) lastChecked = Date.now();
      try {
        const status = await postJson<{ state: string; arrived?: string; balance?: string }>("/api/fund/status", { approval: quote.approval, txHash: hash, askVendor });
        if (status.state === "arrived" && status.arrived) {
          setStage({ at: "arrived", quote, hash, arrived: status.arrived });
          return;
        }
        setStage({ at: "sent", quote, hash, state: status.state, balance: status.balance });
      } catch {
        // A failed read is retried at the next poll; the funds are on their way whatever this page reads.
      }
    }
    if (!token.stop) setStage({ at: "stopped", reason: "Seametry has not seen the funds arrive after 30 minutes. They left your wallet; check the bridge tracker below. Seametry keeps watching and the team is told.", sent: { quote, hash } });
  };

  const sign = async (initial: FundQuote) => {
    if (!evm) return;
    const { provider } = evm.wallet;
    let current = initial;
    funnel("fund_signature_requested", { wallet, quoteId: current.fundingId });
    try {
      setStage({ at: "signing", quote: current, doing: `Switch your wallet to ${current.source.name}.` });
      await switchToChain(provider, current.source.evmChainId, current.source.name);
      const needed = () => BigInt(current.amount);
      let allowed = await allowance(provider, current.source.token.address, evm.address, current.spender);
      if (allowed < needed()) {
        setStage({ at: "signing", quote: current, doing: `Approve exactly ${formatAmount(current.amount, current.source.token.decimals)} ${current.source.token.symbol} for Delora's contract in your wallet.` });
        const approval = await approve(provider, evm.address, current.source.token.address, current.spender, needed());
        setStage({ at: "signing", quote: current, doing: "Waiting for the approval to confirm." });
        if (!(await confirmed(provider, approval))) throw new Error("The approval reverted on chain. Nothing was sent.");
        allowed = needed();
      }
      if (Date.now() > Date.parse(current.expiresAt)) {
        setStage({ at: "signing", quote: current, doing: "The quote expired while approving. Getting a fresh one." });
        current = await fetchQuote(quotedTarget.current!);
        if (allowed < BigInt(current.amount)) {
          setStage({ at: "quoted", quote: current });
          return;
        }
      }
      setStage({ at: "signing", quote: current, doing: "Confirm the transfer in your wallet." });
      const hash = await send(provider, evm.address, current.call);
      funnel("fund_sent", { wallet, quoteId: current.fundingId });
      void postJson("/api/fund/submitted", { approval: current.approval, txHash: hash }).catch(() => {});
      setStage({ at: "sent", quote: current, hash, state: "arriving" });
      void watch(current, hash);
    } catch (error) {
      if (declined(error)) {
        funnel("fund_signature_declined", { wallet, quoteId: current.fundingId });
        setStage({ at: "stopped", reason: "You declined in your wallet. Nothing was sent." });
      } else {
        setStage({ at: "stopped", reason: `Stopped before sending: ${error instanceof Error ? error.message : String(error)}` });
      }
    }
  };

  if (!open) {
    return (
      <div className={styles.fundStep}>
        <QuietAction type="button" onClick={() => void start()}>Fund from another chain</QuietAction>
      </div>
    );
  }

  const tracker = (quote: FundQuote, hash: string) => (
    <ul className={styles.fundLinks}>
      <li><a href={quote.source.explorerTx + hash} target="_blank" rel="noreferrer">Read the transfer on {quote.source.name}</a></li>
      {quote.bridgeScan ? <li><a href={quote.bridgeScan.replace("{txHash}", hash)} target="_blank" rel="noreferrer">Bridge tracker ({quote.adapter})</a></li> : null}
    </ul>
  );

  return (
    <section className={styles.fundStep} aria-label="Fund from another chain">
      {entry.from === "shortfall" ? (
        <p>
          Send {arrives === "SOL" ? "SOL for network fees" : "USDC"} into this wallet from a wallet on another chain. Delora routes it; your other wallet signs and sends it, and Seametry never holds it. At least {formatAmount(entry.shortfall.atoms, destScale)} {arrives} is needed.
        </p>
      ) : (
        <>
          <p>Send USDC, or SOL for network fees, into this wallet from a wallet on another chain. Delora routes it; your other wallet signs and sends it, and Seametry never holds it.</p>
          <div className={styles.fundTo}>
            <span>Arrives in</span>
            <Id value={wallet} label="wallet address" />
          </div>
          {stage.at === "choose" || stage.at === "quoting" || stage.at === "quoted" ? (
            <div className={styles.fundAmount}>
              <div className={styles.fundChoices} role="group" aria-label="What arrives">
                {(["USDC", "SOL"] as const).map((choice) => (
                  <QuietAction key={choice} type="button" aria-pressed={choice === asset} disabled={stage.at === "quoting"}
                    onClick={() => { setAsset(choice); setAmountProblem(undefined); setStage({ at: "choose" }); }}>
                    {choice === "SOL" ? "SOL for fees" : "USDC"}
                  </QuietAction>
                ))}
              </div>
              <Field
                id="fund-amount-to-arrive"
                label="Amount to arrive"
                endAdornment={asset}
                inputMode="decimal"
                autoComplete="off"
                placeholder={asset === "SOL" ? "0.005" : "25"}
                value={typed}
                disabled={stage.at === "quoting"}
                invalid={Boolean(amountProblem)}
                message={amountProblem ?? (asset === "SOL" ? "SOL pays network fees and account rent for this wallet's purchases." : "The quote is sized so at least this much USDC arrives.")}
                onChange={(event) => { setTyped(event.target.value); setAmountProblem(undefined); setStage({ at: "choose" }); }}
              />
            </div>
          ) : null}
        </>
      )}
      {!evm ? (
        wallets === undefined ? <p>Looking for a wallet in this browser.</p>
          : wallets.length === 0 ? <p>No EVM wallet was found in this browser. Send {arrives} to the address above from an exchange or another wallet instead.</p>
            : (
              <div className={styles.fundChoices}>
                {wallets.map((choice) => <QuietAction key={choice.name} type="button" onClick={() => void connect(choice)}>{`Connect ${choice.name}`}</QuietAction>)}
              </div>
            )
      ) : (
        <>
          <div className={styles.fundTo}>
            <span>Paying from</span>
            <Id value={evm.address} label="source wallet address" />
          </div>
          {stage.at === "choose" || stage.at === "quoting" || stage.at === "quoted" ? (
            <div className={styles.fundChoices} role="group" aria-label="Pay with">
              {sources.map((entry) => (
                <QuietAction key={entry.key} type="button" aria-pressed={entry.key === source} disabled={stage.at === "quoting"}
                  onClick={() => { setSource(entry.key); setStage({ at: "choose" }); }}>
                  {`${entry.token.symbol} on ${entry.chain.name}`}
                </QuietAction>
              ))}
            </div>
          ) : null}
          {stage.at === "choose" ? <ContinueAction type="button" onClick={() => void quote()}>Get a quote</ContinueAction> : null}
          {stage.at === "quoting" ? <p>Asking Delora for a route and checking it.</p> : null}
          {stage.at === "quoted" ? (
            <div className={styles.fundQuote}>
              <dl>
                <dt>You send</dt><dd>{formatAmount(stage.quote.amount, stage.quote.source.token.decimals)} {stage.quote.source.token.symbol} on {stage.quote.source.name}</dd>
                <dt>Arrives, at least</dt><dd>{formatAmount(stage.quote.minOut, stage.quote.dest.decimals)} {stage.quote.dest.symbol}</dd>
                <dt>Expected</dt><dd>{formatAmount(stage.quote.expectedOut, stage.quote.dest.decimals)} {stage.quote.dest.symbol}</dd>
                <dt>Fees</dt><dd>{feesLine(stage.quote.cost)}</dd>
                <dt>Route</dt><dd>{stage.quote.adapter}{stage.quote.estimatedTimeSec ? `, about ${Math.max(1, Math.round(stage.quote.estimatedTimeSec / 60))} min` : ""}</dd>
                <dt>Contract</dt><dd><Id value={stage.quote.spender} label="Delora contract address" /></dd>
              </dl>
              <p>Delora&apos;s own fee and the bridge&apos;s costs are inside the difference between what you send and what arrives. An approval for exactly the amount sent comes first if the contract has none.</p>
              <ContinueAction type="button" onClick={() => void sign(stage.quote)}>Approve and send</ContinueAction>
            </div>
          ) : null}
          {stage.at === "signing" ? <p role="status">{stage.doing}</p> : null}
          {stage.at === "sent" ? (
            <div role="status">
              <p>{stateWords(stage.state)}</p>
              {stage.balance ? <p>This wallet now holds {stage.balance} {stage.quote.dest.symbol}.</p> : null}
              {tracker(stage.quote, stage.hash)}
            </div>
          ) : null}
          {stage.at === "arrived" ? (
            <div role="status">
              <p>{formatAmount(stage.arrived, stage.quote.dest.decimals)} {stage.quote.dest.symbol} arrived in your Solana wallet.</p>
              {tracker(stage.quote, stage.hash)}
              {standalone
                ? <ContinueAction type="button" onClick={onClose}>Close Fund wallet</ContinueAction>
                : <ContinueAction type="button" onClick={onArrived}>Continue to buy</ContinueAction>}
            </div>
          ) : null}
        </>
      )}
      {stage.at === "stopped" ? (
        <div role="alert">
          <p>{stage.reason}</p>
          {stage.sent ? tracker(stage.sent.quote, stage.sent.hash) : <QuietAction type="button" onClick={() => setStage({ at: "choose" })}>Start again</QuietAction>}
        </div>
      ) : null}
    </section>
  );
}

/**
 * The standalone Fund wallet sheet, one composition for both ways in: the
 * order sheet's Receiving wallet and the header's wallet menu. Closing it,
 * by its close control or after arrival, asks the header to read the
 * wallet's balances again, so what arrived shows in the chip.
 */
export function FundWalletSheet({ wallet, open, onClose }: { wallet: string; open: boolean; onClose: () => void }) {
  const close = () => {
    onClose();
    window.dispatchEvent(new Event(BALANCES_CHANGED));
  };
  return (
    <ModalSheet open={open} onClose={close} register="Funding" title="Fund wallet" closeLabel="Close">
      {open ? <FundStep wallet={wallet} entry={{ from: "standalone" }} onArrived={close} onClose={close} /> : null}
    </ModalSheet>
  );
}
