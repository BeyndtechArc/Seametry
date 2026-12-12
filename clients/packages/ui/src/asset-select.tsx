"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { typedFits } from "./components";
import { Icon } from "./icons";
import { LotMarkImage } from "./lot-mark-image";
import styles from "./asset-select.module.css";

export type AssetOption = {
  key: string;
  symbol: string;
  /** The chain's name, read under the symbol. */
  chain: string;
  /** The token's mark, a file the site serves. */
  logo?: string;
  /** The chain's mark, a file the site serves, shown as a badge on the token's. */
  chainLogo?: string;
  /** What the holder holds of it, already in words, shown at the row's end. */
  amount?: string;
};

/** components.md, Asset select: the token's mark with its chain's as a badge. */
export function AssetMark({ option }: { option: AssetOption }) {
  return (
    <span className={styles.mark}>
      <LotMarkImage symbol={option.symbol} src={option.logo} />
      {option.chainLogo ? <img className={styles.badge} src={option.chainLogo} alt="" width={16} height={16} /> : null}
    </span>
  );
}

function AssetWords({ option }: { option: AssetOption }) {
  return (
    <span className={styles.words}>
      <b>{option.symbol}</b>
      <small>{option.chain}</small>
    </span>
  );
}

/**
 * components.md, Asset select. A listbox rather than a native select,
 * because a native option cannot carry the two marks that tell USDC on Base
 * from USDC on Polygon at a glance.
 */
export function AssetSelect({ label, options, value, onChange, disabled = false }: {
  label: string;
  options: AssetOption[];
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const chosen = options.find((option) => option.key === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (!chosen) return null;
  if (options.length === 1) {
    return (
      <span className={styles.single}>
        <AssetMark option={chosen} />
        <AssetWords option={chosen} />
      </span>
    );
  }

  const choose = (key: string) => {
    onChange(key);
    setOpen(false);
    button.current?.focus();
  };

  const move = (event: KeyboardEvent<HTMLUListElement>) => {
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      rows[(at + step + rows.length) % rows.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      rows[event.key === "Home" ? 0 : rows.length - 1]?.focus();
    } else if (event.key === "Escape") {
      // Without this the sheet's dialog reads the same Escape as its own and closes.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className={styles.select} ref={root}>
      <button
        ref={button}
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}, ${chosen.symbol} on ${chosen.chain}`}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <AssetMark option={chosen} />
        <AssetWords option={chosen} />
        <Icon name="expand" className={styles.caret} aria-hidden="true" />
      </button>
      {open ? (
        <ul id={listId} className={styles.list} role="listbox" aria-label={label} onKeyDown={move}>
          {options.map((option) => (
            <li
              key={option.key}
              role="option"
              aria-selected={option.key === chosen.key}
              aria-label={`${option.symbol} on ${option.chain}`}
              tabIndex={-1}
              className={styles.option}
              onClick={() => choose(option.key)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  choose(option.key);
                }
              }}
            >
              <AssetMark option={option} />
              <AssetWords option={option} />
              {option.amount !== undefined ? <span className={styles.held}>{option.amount}</span> : null}
              {option.key === chosen.key ? <Icon name="check" className={styles.tick} aria-hidden="true" /> : <span className={styles.tick} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * components.md, Transfer card: one side of a transfer. The amount is the
 * caller's: a TransferAmount the holder types, or a figure a quote stated.
 */
export function TransferCard({ side, wallet, select, amount, message, messageId, balance, quick, invalid = false }: {
  side: string;
  wallet?: ReactNode;
  select: ReactNode;
  amount: ReactNode;
  message?: ReactNode;
  /** The message's id, for the TransferAmount that it describes. */
  messageId?: string;
  /** What the wallet on this side holds, with when it was read. */
  balance?: ReactNode;
  /** QuickAmounts, set beside the balance they are fractions of. */
  quick?: ReactNode;
  invalid?: boolean;
}) {
  return (
    <section className={styles.card} aria-label={side} data-invalid={invalid || undefined}>
      <div className={styles.top}>
        <span>{side}</span>
        {wallet}
      </div>
      <div className={styles.main}>
        {select}
        <div className={styles.amount}>{amount}</div>
      </div>
      {balance || quick ? <AmountFoot balance={balance} quick={quick} /> : null}
      {message ? <p className={styles.message} id={messageId}>{message}</p> : null}
    </section>
  );
}

/**
 * components.md, Transfer card, foot line: a balance and the quick amounts
 * that are fractions of it. Exported for an amount field outside a card, so
 * every amount the holder types sits over the same line.
 */
export function AmountFoot({ balance, quick }: { balance?: ReactNode; quick?: ReactNode }) {
  return (
    <div className={styles.foot}>
      <span className={styles.balance}>{balance}</span>
      {quick}
    </div>
  );
}

/** The amount a holder types into a Transfer card, named by its own label since the card's side names the card. */
export function TransferAmount({ label, value, onChange, placeholder, describedBy, disabled = false, invalid = false }: {
  label: string;
  describedBy?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <input
      className={styles.input}
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      pattern="[0-9]+([.][0-9]*)?"
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(event) => {
        if (typedFits(event.currentTarget.value, "decimal")) onChange(event.currentTarget.value);
      }}
    />
  );
}

/**
 * components.md, Transfer card, quick amounts: fractions of what the wallet
 * holds, typed into the amount for the holder. Their arithmetic is the
 * caller's, in atoms.
 */
export function QuickAmounts({ label, choices, disabled = false }: { label: string; choices: { label: string; pick: () => void }[]; disabled?: boolean }) {
  return (
    <span className={styles.quick} role="group" aria-label={label}>
      {choices.map((choice) => (
        <button key={choice.label} type="button" disabled={disabled} onClick={choice.pick}>{choice.label}</button>
      ))}
    </span>
  );
}

/**
 * What a balance reading shows in a Transfer card's foot line. The figure
 * arrives already formatted with its unit; undefined means the source
 * answered without this asset, which is "no observation", never a zero.
 */
export type BalanceShown =
  | { state: "reading" }
  | { state: "unavailable"; reason: string }
  | { state: "read"; figure: string | undefined; source: string; observedAt: string };

/**
 * components.md, Transfer card, balance: the figure, then the time it was
 * read; the endpoint that answered is in its title, so the figure keeps its
 * source and age without a second line.
 */
export function TransferBalance({ shown }: { shown: BalanceShown }) {
  if (shown.state === "reading") return <span>Reading balance</span>;
  if (shown.state === "unavailable") return <span title={shown.reason}>Balance unavailable</span>;
  if (shown.figure === undefined) return <span>Balance: no observation</span>;
  const read = new Date(shown.observedAt);
  return (
    <span title={`Read through ${shown.source} at ${read.toLocaleTimeString()}`}>
      Balance {shown.figure}, {read.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}

/**
 * Two Transfer cards with the direction cell between them: what leaves, then
 * what arrives. Given `onSwitch`, the cell is the control that swaps the two
 * sides; without it the transfer runs one way only and the cell is a mark.
 * Without `receive` the send card stands alone, cell and all, until a quote
 * states what arrives.
 */
export function TransferCards({ send, receive, onSwitch, switchDisabled = false }: { send: ReactNode; receive?: ReactNode; onSwitch?: () => void; switchDisabled?: boolean }) {
  return (
    <div className={styles.pair}>
      {send}
      {receive === undefined ? null : onSwitch ? (
        <button type="button" className={styles.direction} aria-label="Switch direction" disabled={switchDisabled} onClick={onSwitch}><Icon name="switch" /></button>
      ) : (
        <span className={styles.direction} aria-hidden="true"><Icon name="arrow-down" /></span>
      )}
      {receive}
    </div>
  );
}
