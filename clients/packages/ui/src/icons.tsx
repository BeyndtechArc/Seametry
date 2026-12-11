import type { SVGProps } from "react";
import { ArrowClockwise, ArrowDown, ArrowLeft, ArrowRight, ArrowSquareOut, ArrowUpRight, ArrowsDownUp, Bank, Basket, BookOpenText, CaretDown, Certificate, ChartPie, Check, CircleHalf, CircleNotch, ClockCounterClockwise, Copy, CurrencyDollar, Desktop, DownloadSimple, EnvelopeSimple, Flask, FunnelSimple, Info, Key, MagnifyingGlass, Moon, Plus, Question, SealCheck, SquaresFour, Sun, Wallet, X, XLogo } from "@phosphor-icons/react/ssr";

// Phosphor supplies the generic interface symbols (foundations.md section 9).
// The ssr entry needs no React context, so the same Icon renders in server
// and client components. Regular weight draws a 16-unit stroke on a 256 grid,
// which is the house 1.5px line at 24px.
const glyphs = {
  activity: ClockCounterClockwise,
  "arrow-up-right": ArrowUpRight,
  "arrow-down": ArrowDown,
  back: ArrowLeft,
  assay: Flask,
  buy: Basket,
  certificate: Certificate,
  check: Check,
  close: X,
  confirm: SealCheck,
  copy: Copy,
  currency: CurrencyDollar,
  desk: SquaresFour,
  download: DownloadSimple,
  entitlement: Bank,
  expand: CaretDown,
  external: ArrowSquareOut,
  filter: FunnelSimple,
  hall: Bank,
  info: Info,
  interest: ChartPie,
  key: Key,
  mail: EnvelopeSimple,
  moon: Moon,
  plus: Plus,
  next: ArrowRight,
  partial: CircleHalf,
  read: BookOpenText,
  refresh: ArrowClockwise,
  running: CircleNotch,
  search: MagnifyingGlass,
  sun: Sun,
  switch: ArrowsDownUp,
  system: Desktop,
  ungraded: Question,
  wallet: Wallet,
  "x-account": XLogo,
} as const;

export type IconName = keyof typeof glyphs;

export function Icon({ name, ...svgProps }: SVGProps<SVGSVGElement> & { name: IconName }) {
  const Glyph = glyphs[name];
  return <Glyph {...svgProps} weight="regular" aria-hidden="true" />;
}
