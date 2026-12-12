import type { Metadata } from "next";
import { connection } from "next/server";
import { Callout } from "@seametry/ui/callout";
import { Id } from "@seametry/ui/id";
import { Identity } from "@seametry/ui/list";
import { formatBalance } from "@/lib/amount";
import { readBaseStocks, type StockReading } from "@/lib/base-stocks";
import { PageHeader } from "../_shell/page-header";
import styles from "./base.module.css";

export const metadata: Metadata = {
  title: "Base stocks | Seametry",
  description: "What the issuer of each Coinbase tokenized stock on Base can do to a holder, read from Base mainnet.",
};

const BASESCAN = "https://basescan.org/token/";

/** The powers B20 gives every token's issuer (docs.base.org/specifications/b20), whether or not one is in use. */
const POWERS = [
  "Seize tokens from a holder's address.",
  "Pause transfers, mints, burns or seizures, each on its own.",
  "Decide who may send, receive or be exempt from seizure, through a policy in Base's policy registry.",
  "Change the display multiplier every balance is shown through, with no built-in timelock.",
  "Rewrite the token's name, symbol and metadata.",
];

const utc = (iso: string) => new Date(iso).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");

function Stock({ stock }: { stock: StockReading }) {
  return (
    <article className={styles.stock} aria-label={stock.symbol}>
      <div className={styles.stockHead}>
        <Identity symbol={stock.symbol} name={stock.name} issuer="Coinbase" />
        <Id value={stock.address} label={`${stock.symbol} contract`} href={`${BASESCAN}${stock.address}`} />
      </div>
      <dl className={styles.facts}>
        <div><dt>Paused</dt><dd>{stock.paused.length === 0 ? "Nothing paused" : stock.paused.join(", ")}</dd></div>
        <div><dt>Seizure</dt><dd>{stock.paused.includes("Seize") ? "Paused" : "Available to the issuer"}</dd></div>
        <div><dt>Supply</dt><dd>{formatBalance(stock.totalSupply, stock.decimals)} {stock.symbol}</dd></div>
        <div><dt>Supply cap</dt><dd>{stock.supplyCap === undefined ? "No cap" : `${formatBalance(stock.supplyCap, stock.decimals)} ${stock.symbol}`}</dd></div>
        <div>
          <dt>Display multiplier</dt>
          <dd>
            {formatBalance(stock.uiMultiplier, 18)}
            {stock.pending ? <small>Scheduled: {formatBalance(stock.pending.multiplier, 18)} from {utc(new Date(stock.pending.effectiveAt * 1000).toISOString())}</small> : null}
          </dd>
        </div>
        {stock.policies.map((policy) => (
          <div key={policy.key}><dt>{policy.label}</dt><dd>{policy.id === 0n ? "Always allow" : `Policy ${policy.id}`}</dd></div>
        ))}
      </dl>
    </article>
  );
}

export default async function BaseStocksPage() {
  await connection();
  const reading = await readBaseStocks();
  return (
    <div className={styles.page}>
      <PageHeader
        title="Base stocks"
        network="Mainnet"
        info={<p>Coinbase&apos;s tokenized stocks on Base, from the verified list at base.org/assets. Each figure is the token contract&apos;s own answer on Base mainnet at the block named. No price is read and nothing here can be bought.</p>}
      />
      {reading.state === "unavailable" ? (
        <Callout tone="blocked" title="Base mainnet could not be read" announce>{reading.reason}</Callout>
      ) : (
        <>
          <p className={styles.provenance}>Read through {reading.source} at block {reading.block.toLocaleString("en-US")}, {utc(reading.observedAt)}.</p>
          <section className={styles.powers} aria-labelledby="powers-title">
            <h2 id="powers-title">What the B20 standard lets the issuer do</h2>
            <ul>{POWERS.map((power) => <li key={power}>{power}</li>)}</ul>
            <p>Role holders: no observation. B20 does not list who holds each role, and the public endpoint refused the event history that would.</p>
          </section>
          <div className={styles.stocks}>
            {reading.stocks.map((stock) => "unavailable" in stock ? (
              <Callout key={stock.symbol} tone="blocked" title={`${stock.symbol} could not be read`}>{stock.unavailable}</Callout>
            ) : <Stock key={stock.symbol} stock={stock} />)}
          </div>
        </>
      )}
    </div>
  );
}
