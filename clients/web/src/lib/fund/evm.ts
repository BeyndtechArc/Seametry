// The ERC-20 calls the Fund step makes, encoded by hand rather than with an
// ABI library: approve(address,uint256), allowance(address,address) and
// balanceOf(address) are fixed layouts, and a library would be the only
// reason to ship one.

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function isEvmAddress(value: string): boolean {
  return ADDRESS.test(value);
}

function word(hex: string): string {
  return hex.padStart(64, "0");
}

function addressWord(address: string): string {
  if (!ADDRESS.test(address)) throw new Error(`${address} is not a 20-byte hex address.`);
  return word(address.slice(2).toLowerCase());
}

/** approve(spender, amount): the exact amount, never an unlimited allowance. */
export function encodeApprove(spender: string, amount: bigint): string {
  if (amount < 0n) throw new Error("An approval amount cannot be negative.");
  return "0x095ea7b3" + addressWord(spender) + word(amount.toString(16));
}

export function encodeAllowance(owner: string, spender: string): string {
  return "0xdd62ed3e" + addressWord(owner) + addressWord(spender);
}

export function encodeBalanceOf(owner: string): string {
  return "0x70a08231" + addressWord(owner);
}

/** A JSON-RPC quantity: lowercase hex with no leading zeroes. */
export function hexQuantity(value: number | bigint): string {
  return "0x" + BigInt(value).toString(16);
}

/**
 * A hex quantity in the form JSON-RPC defines: no leading zeros, zero as
 * "0x0". Delora's calldata carries value as "0x00", which a strict wallet
 * may refuse as an invalid parameter, so every quantity is rewritten here
 * before it leaves for a wallet or a node.
 */
export function canonicalQuantity(hex: string): string {
  return hexQuantity(uintFrom(hex));
}

/** A uint256 return value or quantity as a bigint; an empty answer reads as zero. */
export function uintFrom(hex: string): bigint {
  if (!/^0x[0-9a-fA-F]*$/.test(hex)) throw new Error(`${hex.slice(0, 20)} is not hex.`);
  return hex === "0x" ? 0n : BigInt(hex);
}
