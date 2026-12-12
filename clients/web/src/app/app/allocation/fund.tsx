"use client";

import { useEffect, useRef, useState } from "react";
import { ContinueAction, InfoNote, Key, QuietAction, StepRegister } from "@seametry/ui";
import { AssetSelect, QuickAmounts, TransferAmount, TransferBalance, TransferCard, TransferCards, type AssetOption, type BalanceShown } from "@seametry/ui/asset-select";
import { Callout } from "@seametry/ui/callout";
import { Id } from "@seametry/ui/id";
import { List, ListCell, ListRow } from "@seametry/ui/list";
import { ModalSheet } from "@seametry/ui/modal-sheet";
import { Toast, ToastRegion } from "@seametry/ui/toast";
import { formatAmount, formatBalance, quickChoices } from "@/lib/amount";
import { CHAINS, chainLogo, FUND_SOURCES, tokenLogo } from "@/lib/chains/registry";
import { sendAmount, type ArrivalAsset } from "@/lib/fund/arrival";
import { formatPercentHundredths, type FundingCost } from "@/lib/fund/cost";
import type { SourceHoldings, TransferCheck } from "@/lib/fund/sources";
import { vendorCheckDue } from "@/lib/fund/state";
import { funnel } from "@/lib/funnel";
import type { Shortfall } from "@/lib/refusal";
import { BALANCES_CHANGED, shownHolding, useBalances } from "@/lib/wallet/balance-reading";
import { allowance, approve, confirmed, declined, discoverEvmWallets, nativeBalance, requestAccount, send, sharedAccount, switchToChain, tokenBalance, walletProblem, type EvmWallet } from "@/lib/wallet/evm-wallet";
import styles from "./allocation.module.css";

// The Fund step (docs/decisions/2026-12-10-fund-step-and-delora.md): cover a
// purchase's measured shortfall from an EVM wallet, routed by Delora into
// the connected Solana wallet. The holder's EVM wallet signs and sends;
// Seametry quotes, checks and watches, and never holds the funds.
//
// Two ways in, one step. From the 402 shortfall dialog the target is what the
// purchase measured as missing, and arrival offers "Continue to buy". From the
// order sheet's "Fund wallet" there is no purchase: the holder types the
// amount to send, the quote answers what arrives as USDC or SOL, and
// arrival offers to close.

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

const arrivalOptions: AssetOption[] = (["USDC", "SOL"] as const).map((symbol) => ({
  key: symbol, symbol, chain: CHAINS.solana.name, logo: tokenLogo(symbol), chainLogo: chainLogo(CHAINS.solana.key),
}));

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

const lapsed = (expiresAt: string) => Date.now() > Date.parse(expiresAt);

type FundStatus = { state: string; arrived?: string; balance?: string };

/**
 * Polls the funding's status until it arrives, the page stops watching, or
 * WATCH_MS passes. Delora is asked only when vendorCheckDue says so; the
 * wallet's balance is read every time.
 */
async function watchArrival(approval: string, hash: string, token: { stop: boolean }, report: (status: FundStatus | "timed out") => void) {
  const sentAt = Date.now();
  let lastChecked: number | undefined;
  while (!token.stop && Date.now() - sentAt < WATCH_MS) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    if (token.stop) return;
    const askVendor = vendorCheckDue({ sentAt, lastCheckedAt: lastChecked, now: Date.now() });
    if (askVendor) lastChecked = Date.now();
    try {
      const status = await postJson<FundStatus>("/api/fund/status", { approval, txHash: hash, askVendor });
      report(status);
      if (status.state === "arrived" && status.arrived) return;
    } catch {
      // A failed read is retried at the next poll; the funds are on their way whatever this page reads.
    }
  }
  if (!token.stop) report("timed out");
}

/** The amount the quote is fixed by: what should arrive, or what is sent. */
type Ask = { targetAtoms: string } | { sourceAtoms: string };

type Reading<T> = { state: "reading" } | { state: "read"; value: T } | { state: "unavailable"; reason: string };

/** A refusal this step wrote itself, already in the holder's words. */
class Stop extends Error {}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `${path} answered ${response.status}`);
  return body as T;
}

/** A funding that arrived, in the words its toast says once the holder has moved on. */
export type Funded = { line: string; transfer: string; source: string };

export function FundStep({ wallet, entry, onArrived, onClose, onFunded }: { wallet: string; entry: FundEntry; onArrived: () => void; onClose?: () => void; onFunded?: (funded: Funded) => void }) {
  const standalone = entry.from === "standalone";
  // The standalone dialog opens straight onto the step; the 402 dialog keeps
  // its own words and "Adjust amount", so the step waits behind a button.
  const [open, setOpen] = useState(standalone);
  const [asset, setAsset] = useState<ArrivalAsset>("USDC");
  // The standalone dialog is fixed by what the holder sends, read against
  // the balance beside it; what arrives is the quote's answer, so its card
  // waits for the quote (Storm, 12 December 2026). The shortfall dialog's
  // arrival is fixed by the purchase.
  const [typed, setTyped] = useState("");
  const [amountProblem, setAmountProblem] = useState<string>();
  // What the current quote was fixed by, so a requote after the quote lapsed
  // asks for the same amount even if a field was edited since.
  const quotedAsk = useRef<Ask | undefined>(undefined);
  const [wallets, setWallets] = useState<EvmWallet[]>();
  const [evm, setEvm] = useState<{ wallet: EvmWallet; address: string }>();
  // Several EVM wallets in one browser: the Key opens the list of them.
  const [picking, setPicking] = useState(false);
  const [source, setSource] = useState(sources[0]?.key);
  const [stage, setStage] = useState<Stage>({ at: "choose" });
  const [held, setHeld] = useState<Reading<SourceHoldings>>();
  // Bumped to read both sides' balances again: after a transfer ends, and on Start again.
  const [readings, setReadings] = useState(0);
  const watching = useRef<{ stop: boolean }>({ stop: false });
  const arrives: ArrivalAsset = entry.from === "shortfall" ? entry.shortfall.asset : asset;
  const destScale = arrives === "SOL" ? 9 : 6;
  const picked = sources.find((option) => option.key === source) ?? sources[0]!;

  useEffect(() => () => { watching.current.stop = true; }, []);

  const landing = useBalances(wallet, "mainnet", readings);

  const address = evm?.address;
  useEffect(() => {
    if (!address) return;
    let current = true;
    readJson<SourceHoldings>(`/api/fund/sources?address=${address}`)
      .then((value) => { if (current) setHeld({ state: "read", value }); })
      .catch((error: unknown) => { if (current) setHeld({ state: "unavailable", reason: error instanceof Error ? error.message : String(error) }); });
    return () => { current = false; };
  }, [address, readings]);

  useEffect(() => {
    if (!open) return;
    funnel("fund_opened", { wallet });
    // A wallet that already shares an account with this site is taken up as
    // found, so its balances and quick amounts show without a connect press.
    void discoverEvmWallets().then(async (found) => {
      setWallets(found);
      const shared = await sharedAccount(found);
      if (shared) setEvm((current) => current ?? shared);
    });
    // The standalone dialog mounts a fresh step each time it opens, so this
    // runs once per opening unless the connected wallet itself changes.
  }, [open, wallet]);

  const connect = async (choice: EvmWallet) => {
    try {
      setEvm({ wallet: choice, address: await requestAccount(choice.provider) });
    } catch (error) {
      setStage({ at: "stopped", reason: declined(error) ? "The wallet connection was declined. Nothing was sent." : `The wallet did not connect: ${walletProblem(error)}` });
    }
  };

  /** What the source token's reading says the EVM wallet holds, or undefined while there is none. */
  const heldOf = (key: string): bigint | undefined => {
    if (held?.state !== "read") return undefined;
    const option = sources.find((entry) => entry.key === key);
    const chain = held.value.chains.find((entry) => entry.chain === option?.chain.key);
    if (!option || !chain || "unavailable" in chain) return undefined;
    const atoms = chain.tokens[option.token.address];
    return atoms === undefined ? undefined : BigInt(atoms);
  };

  /** The source side's balance line: a chain that did not answer is unavailable with its reason, not a missing figure. */
  const sourceShown = (key: string): BalanceShown => {
    if (!held || held.state === "reading") return { state: "reading" };
    if (held.state === "unavailable") return held;
    const option = sources.find((entry) => entry.key === key)!;
    const chain = held.value.chains.find((entry) => entry.chain === option.chain.key);
    if (chain && "unavailable" in chain) return { state: "unavailable", reason: chain.unavailable };
    const atoms = heldOf(key);
    return { state: "read", figure: atoms === undefined ? undefined : `${formatBalance(atoms, option.token.decimals)} ${option.token.symbol}`, source: chain?.source ?? "no source", observedAt: held.value.observedAt };
  };

  const ask = (): Ask | undefined => {
    if (entry.from === "shortfall") return { targetAtoms: entry.shortfall.atoms };
    const parsed = sendAmount(typed, picked.token);
    if ("refused" in parsed) {
      setAmountProblem(parsed.refused);
      return undefined;
    }
    setAmountProblem(undefined);
    return { sourceAtoms: parsed.atoms };
  };

  const fetchQuote = (fixed: Ask, arrival: ArrivalAsset = arrives): Promise<FundQuote> => postJson<FundQuote>("/api/fund/quote", {
    wallet, purpose: arrival === "SOL" ? "gas" : "settlement", sourceChain: picked.chain.key, sourceToken: picked.token.address, sourceAddress: evm!.address, ...fixed,
  });

  /** Quotes the typed amount; choosing what arrives on a stated quote asks again for the same amount. */
  const quote = async (arrival: ArrivalAsset = arrives) => {
    if (!evm) return;
    const fixed = ask();
    if (fixed === undefined) return;
    quotedAsk.current = fixed;
    setStage({ at: "quoting" });
    try {
      const fresh = await fetchQuote(fixed, arrival);
      setStage({ at: "quoted", quote: fresh });
      funnel("fund_quote_shown", { wallet, quoteId: fresh.fundingId });
    } catch (error) {
      setStage({ at: "stopped", reason: `No quote: ${error instanceof Error ? error.message : String(error)} Nothing was sent.` });
    }
  };

  const watch = (quote: FundQuote, hash: string) => {
    watching.current = { stop: false };
    void watchArrival(quote.approval, hash, watching.current, (status) => {
      if (status === "timed out") {
        setStage({ at: "stopped", reason: "Seametry has not seen the funds arrive after 30 minutes. They left your wallet; check the bridge tracker below. Seametry keeps watching and the team is told.", sent: { quote, hash } });
      } else if (status.state === "arrived" && status.arrived) {
        setStage({ at: "arrived", quote, hash, arrived: status.arrived });
        setReadings((count) => count + 1);
        onFunded?.({ line: `${formatAmount(status.arrived, quote.dest.decimals)} ${quote.dest.symbol} arrived in your Solana wallet from ${quote.source.name}.`, transfer: quote.source.explorerTx + hash, source: quote.source.name });
      } else {
        setStage({ at: "sent", quote, hash, state: status.state, balance: status.balance });
      }
    });
  };

  const sign = async (initial: FundQuote) => {
    if (!evm) return;
    const { provider } = evm.wallet;
    let current = initial;
    // Which request the wallet was answering when it stopped, so the words
    // say what did not happen instead of repeating the wallet's own.
    let doing: "switching" | "approving" | "sending" = "switching";
    funnel("fund_signature_requested", { wallet, quoteId: current.fundingId });
    try {
      const chain = FUND_SOURCES.find((entry) => entry.key === current.source.chain);
      const { name } = current.source;
      const { symbol, decimals, address: token } = current.source.token;
      setStage({ at: "signing", quote: current, doing: `Switch your wallet to ${name}.` });
      await switchToChain(provider, current.source.evmChainId, name);
      setStage({ at: "signing", quote: current, doing: `Reading what your wallet holds on ${name}.` });
      const holding = await tokenBalance(provider, token, evm.address);
      if (holding < BigInt(current.amount)) throw new Stop(`Your wallet holds ${formatAmount(holding, decimals)} ${symbol} on ${name}, and this transfer sends ${formatAmount(current.amount, decimals)} ${symbol}. Lower the amount or choose another source. No funds left your wallet.`);
      if ((await nativeBalance(provider, evm.address)) === 0n) {
        const coin = chain?.native.symbol ?? "coin";
        throw new Stop(`Your wallet holds no ${coin} on ${name} to pay the network fee. Add a little ${coin} on ${name}, then try again. No funds left your wallet.`);
      }
      const needed = () => BigInt(current.amount);
      let allowed = await allowance(provider, token, evm.address, current.spender);
      if (allowed < needed()) {
        doing = "approving";
        setStage({ at: "signing", quote: current, doing: `Approve exactly ${formatAmount(current.amount, decimals)} ${symbol} for Delora's contract in your wallet.` });
        const approval = await approve(provider, evm.address, token, current.spender, needed());
        setStage({ at: "signing", quote: current, doing: "Waiting for the approval to confirm." });
        if (!(await confirmed(provider, approval))) throw new Stop("The approval reverted on chain. No funds left your wallet.");
        allowed = needed();
      }
      if (lapsed(current.expiresAt)) {
        setStage({ at: "signing", quote: current, doing: "The quote expired while approving. Getting a fresh one." });
        current = await fetchQuote(quotedAsk.current!);
        if (allowed < BigInt(current.amount)) {
          setStage({ at: "quoted", quote: current });
          return;
        }
      }
      doing = "sending";
      setStage({ at: "signing", quote: current, doing: `Asking ${name} whether it would run this transfer.` });
      // Advisory: when the check cannot be made, the wallet's own simulation still stands between the holder and a failing transfer.
      const check = await postJson<TransferCheck>("/api/fund/preflight", { approval: current.approval, call: current.call }).catch(() => undefined);
      if (check && "refused" in check) throw new Stop(`${name} would refuse this transfer as quoted, so your wallet was not asked to sign it: ${check.refused} (asked through ${check.source}). No funds left your wallet.`);
      setStage({ at: "signing", quote: current, doing: "Confirm the transfer in your wallet." });
      const hash = await send(provider, evm.address, current.call);
      funnel("fund_sent", { wallet, quoteId: current.fundingId });
      void postJson("/api/fund/submitted", { approval: current.approval, txHash: hash }).catch(() => {});
      setStage({ at: "sent", quote: current, hash, state: "arriving" });
      watch(current, hash);
    } catch (error) {
      if (declined(error)) {
        funnel("fund_signature_declined", { wallet, quoteId: current.fundingId });
        setStage({ at: "stopped", reason: "You declined in your wallet. Nothing was sent." });
        return;
      }
      const words = error instanceof Stop ? error.message : {
        switching: `Your wallet did not switch to ${current.source.name}: ${walletProblem(error)}. No funds left your wallet.`,
        approving: `The approval did not go through: ${walletProblem(error)}. No funds left your wallet.`,
        sending: `The transfer was not sent: ${walletProblem(error)}. No funds left your wallet.`,
      }[doing];
      setStage({ at: "stopped", reason: words });
    }
  };

  if (!open) {
    return (
      <div className={styles.fundStep}>
        <QuietAction type="button" onClick={() => setOpen(true)}>Fund from another chain</QuietAction>
      </div>
    );
  }

  const stoppedEarly = stage.at === "stopped" && !stage.sent;
  const editable = stage.at === "choose" || stage.at === "quoting" || stage.at === "quoted" || stoppedEarly;
  const quoting = stage.at === "quoting";
  const shown = "quote" in stage ? stage.quote : stage.at === "stopped" ? stage.sent?.quote : undefined;
  const reset = () => setStage({ at: "choose" });
  const startAgain = () => {
    setTyped("");
    setAmountProblem(undefined);
    quotedAsk.current = undefined;
    setReadings((count) => count + 1);
    reset();
  };
  const typeSend = (value: string) => {
    setTyped(value);
    setAmountProblem(undefined);
    reset();
  };

  const sourceHeld = heldOf(picked.key);
  const sourceOptions: AssetOption[] = sources.map(({ chain, token, key }) => {
    const atoms = heldOf(key);
    return { key, symbol: token.symbol, chain: chain.name, logo: tokenLogo(token.symbol), chainLogo: chainLogo(chain.key), amount: atoms === undefined ? undefined : formatBalance(atoms, token.decimals) };
  });

  const arrival = entry.from === "shortfall" ? formatAmount(entry.shortfall.atoms, destScale) : shown ? formatAmount(shown.minOut, shown.dest.decimals) : undefined;
  const chooseArrival = (key: string) => {
    setAsset(key as ArrivalAsset);
    if (stage.at === "quoted") void quote(key as ArrivalAsset);
  };

  const tracker = (quote: FundQuote, hash: string) => (
    <ul className={styles.fundLinks}>
      <li><a href={quote.source.explorerTx + hash} target="_blank" rel="noreferrer">Read the transfer on {quote.source.name}</a></li>
      {quote.bridgeScan ? <li><a href={quote.bridgeScan.replace("{txHash}", hash)} target="_blank" rel="noreferrer">Bridge tracker ({quote.adapter})</a></li> : null}
    </ul>
  );

  const progress = (quote: FundQuote, hash: string, state: string, arrived?: string, stopped?: string) => {
    const refused = stopped ?? (state === "refund_pending" || state === "refunded" || state === "failed" ? stateWords(state) : undefined);
    return (
      <>
        <StepRegister label="Funding progress" steps={[
          { title: `Sent on ${quote.source.name}`, glyph: "wallet", state: "done" },
          refused
            ? { title: `Bridging by ${quote.adapter}`, glyph: "refresh", state: "stopped", problem: { plain: refused } }
            : { title: `Bridging by ${quote.adapter}`, glyph: "refresh", state: arrived ? "done" : "now", note: stateWords(state) },
          {
            title: arrived ? `${formatAmount(arrived, quote.dest.decimals)} ${quote.dest.symbol} arrived in your Solana wallet` : "Arrives in your Solana wallet",
            glyph: "check",
            state: arrived ? "done" : "waiting",
          },
        ]} />
        {tracker(quote, hash)}
      </>
    );
  };

  const action = (() => {
    if (!evm) {
      if (wallets === undefined) return <Key type="button" busy busyLabel="Looking for a wallet">Connect EVM wallet</Key>;
      if (wallets.length === 0) return null;
      if (wallets.length === 1) return <Key type="button" onClick={() => void connect(wallets[0]!)}>{`Connect ${wallets[0]!.name}`}</Key>;
      return picking ? null : <Key type="button" onClick={() => setPicking(true)}>Connect EVM wallet</Key>;
    }
    switch (stage.at) {
      case "choose": return <Key type="button" onClick={() => void quote()}>Get a quote</Key>;
      case "quoting": return <Key type="button" busy busyLabel="Getting a quote">Get a quote</Key>;
      case "quoted": return <Key type="button" onClick={() => void sign(stage.quote)}>Approve and send</Key>;
      case "signing": return <Key type="button" busy busyLabel="Waiting for wallet">Approve and send</Key>;
      case "arrived": return standalone
        ? <ContinueAction type="button" onClick={onClose}>Close Fund wallet</ContinueAction>
        : <ContinueAction type="button" onClick={onArrived}>Continue to buy</ContinueAction>;
      case "stopped": return stage.sent ? null : <ContinueAction type="button" onClick={startAgain}>Start again</ContinueAction>;
      default: return null;
    }
  })();

  return (
    <section className={styles.fundStep} aria-label="Fund from another chain">
      {standalone ? null : (
        <div className={styles.fundHead}>
          <b>From another chain</b>
          <FundNote />
        </div>
      )}
      <TransferCards
        send={
          <TransferCard
            side="You send"
            wallet={evm ? <Id value={evm.address} label="source wallet address" size="micro" /> : <span>EVM wallet not connected</span>}
            select={<AssetSelect label="Pay with" options={sourceOptions} value={picked.key} disabled={!editable || quoting} onChange={(key) => { setSource(key); reset(); }} />}
            amount={standalone && editable ? (
              <TransferAmount
                label="Amount to send"
                placeholder="0"
                value={typed}
                disabled={quoting}
                invalid={Boolean(amountProblem)}
                describedBy="fund-send-message"
                onChange={typeSend}
              />
            ) : shown ? formatAmount(shown.amount, shown.source.token.decimals) : null}
            messageId="fund-send-message"
            invalid={standalone && Boolean(amountProblem)}
            message={standalone ? amountProblem : undefined}
            balance={evm ? <TransferBalance shown={sourceShown(picked.key)} /> : undefined}
            quick={standalone && editable && sourceHeld !== undefined ? (
              <QuickAmounts label={`Send part of your ${picked.token.symbol} on ${picked.chain.name}`} disabled={quoting || sourceHeld === 0n}
                choices={quickChoices(sourceHeld, picked.token.decimals, typeSend)} />
            ) : undefined}
          />
        }
        receive={arrival === undefined ? undefined : (
          <TransferCard
            side="You receive"
            wallet={<Id value={wallet} label="wallet address" size="micro" />}
            select={standalone
              ? <AssetSelect label="Arrives as" options={arrivalOptions} value={asset} disabled={stage.at !== "quoted"} onChange={chooseArrival} />
              : <AssetSelect label="Arrives as" options={arrivalOptions.filter((option) => option.key === arrives)} value={arrives} onChange={() => undefined} />}
            amount={arrival}
            message={arrives === "SOL" ? "SOL pays network fees and account rent for this wallet's purchases."
              : standalone ? "At least this much USDC arrives, after every fee."
                : "The quote is sized so at least this much USDC arrives."}
            balance={<TransferBalance shown={shownHolding(landing, arrives)} />}
          />
        )}
      />
      {!evm && wallets?.length === 0 ? <p>No EVM wallet was found in this browser. Send {arrives} to this wallet&apos;s address from an exchange or another wallet instead.</p> : null}
      {!evm && picking && wallets ? (
        <List label="EVM wallets in this browser">
          {wallets.map((choice) => (
            <ListRow key={choice.name} label={`Connect ${choice.name}`} onSelect={() => void connect(choice)}>
              <ListCell><b>{choice.name}</b></ListCell>
            </ListRow>
          ))}
        </List>
      ) : null}
      {stage.at === "quoted" || stage.at === "signing" ? (
        <dl className={styles.fundTerms}>
          <dt>Arrives, at least</dt><dd>{formatAmount(stage.quote.minOut, stage.quote.dest.decimals)} {stage.quote.dest.symbol}</dd>
          <dt>Expected</dt><dd>{formatAmount(stage.quote.expectedOut, stage.quote.dest.decimals)} {stage.quote.dest.symbol}</dd>
          <dt>Fees</dt><dd>{feesLine(stage.quote.cost)}</dd>
          <dt>Route</dt><dd>{stage.quote.adapter}{stage.quote.estimatedTimeSec ? `, about ${Math.max(1, Math.round(stage.quote.estimatedTimeSec / 60))} min` : ""}</dd>
          <dt>Contract</dt><dd><Id value={stage.quote.spender} label="Delora contract address" /></dd>
        </dl>
      ) : null}
      {stage.at === "signing" ? <p role="status" className={styles.fundDoing}>{stage.doing}</p> : null}
      {stage.at === "sent" ? (
        <div role="status" className={styles.fundProgress}>
          {progress(stage.quote, stage.hash, stage.state)}
          {stage.balance ? <p>This wallet now holds {stage.balance} {stage.quote.dest.symbol}.</p> : null}
        </div>
      ) : null}
      {stage.at === "arrived" ? <div role="status" className={styles.fundProgress}>{progress(stage.quote, stage.hash, "arrived", stage.arrived)}</div> : null}
      {stage.at === "stopped" ? (
        stage.sent
          ? <div className={styles.fundProgress}>{progress(stage.sent.quote, stage.sent.hash, "arriving", undefined, stage.reason)}</div>
          : <Callout tone="blocked" title="Funding stopped" announce>{stage.reason}</Callout>
      ) : null}
      <div className={styles.fundAction}>
        <span className={styles.fundPowered}>Powered by Delora</span>
        {action}
      </div>
    </section>
  );
}

/** What the Fund step assumes, beside its title: who routes, who signs, and what the fees line holds. */
function FundNote() {
  return (
    <InfoNote label="How funding works">
      <p>Delora routes the transfer; your EVM wallet signs and sends it, and Seametry never holds it. Fees are Delora&apos;s fee, the bridge&apos;s costs and Seametry&apos;s funding fee, read as the difference between what you send and what arrives. An approval for exactly the amount sent comes first if Delora&apos;s contract has none.</p>
    </InfoNote>
  );
}

/**
 * The standalone Fund wallet sheet, one composition for both ways in: the
 * order sheet's Receiving wallet and the header's wallet menu. Closing it,
 * by its close control or after arrival, asks the header to read the
 * wallet's balances again, so what arrived shows in the chip.
 */
export function FundWalletSheet({ wallet, open, onClose }: { wallet: string; open: boolean; onClose: () => void }) {
  const [funded, setFunded] = useState<Funded>();
  const close = () => {
    onClose();
    window.dispatchEvent(new Event(BALANCES_CHANGED));
  };
  return (
    <>
      <ModalSheet open={open} onClose={close} register="Funding" title="Fund wallet" aside={<FundNote />} closeLabel="Close">
        {open ? <FundStep wallet={wallet} entry={{ from: "standalone" }} onArrived={close} onClose={close} onFunded={setFunded} /> : null}
      </ModalSheet>
      {/* The open sheet is a modal dialog that covers and inerts the page,
          so the toast waits for the holder to move on; the sheet already
          shows the arrival while it is open. */}
      <ToastRegion label="Funding">
        {funded && !open ? (
          <Toast
            state="done"
            title="Funds arrived"
            line={funded.line}
            countdown
            onOpen={() => window.open(funded.transfer, "_blank", "noopener,noreferrer")}
            openLabel={`Funds arrived, read the transfer on ${funded.source}`}
            onDismiss={() => setFunded(undefined)}
            dismissLabel="Dismiss Funds arrived"
          />
        ) : null}
      </ToastRegion>
    </>
  );
}
