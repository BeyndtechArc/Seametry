"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RouteAction } from "@seametry/ui";
import { ThemeControl } from "@seametry/ui/theme-control";
import { BrandMark } from "../../brand-mark";
import styles from "./house-rail.module.css";

export type PublicDestination = "home" | "docs" | "thesis" | "research" | "sign-in";

const primaryLinks: Array<{ id: PublicDestination; label: string; href: string }> = [
  { id: "home", label: "Home", href: "/" },
  { id: "docs", label: "Docs", href: "/docs" },
  { id: "research", label: "Research", href: "/research" },
  { id: "thesis", label: "Thesis", href: "/thesis" },
];

// Every public route answers `private, no-store` with a nonce minted per
// request, so a prefetched payload is never reused. A prefetch here would buy
// a render and throw it away, so the rail reads a page only when it is chosen.

export function HouseRail({ current }: { current?: PublicDestination }) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <div className={styles.railWrap}>
      <header className={styles.houseRail} data-scrolled={scrolled || undefined}>
        <button
          className={styles.menuControl}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="public-mobile-navigation"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            {menuOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M5 9h14M5 15h14" />}
          </svg>
        </button>
        <BrandMark compactOnNarrow />
        <nav className={styles.primaryNav} aria-label="Primary">
          {primaryLinks.map((link) => (
            <Link key={link.id} href={link.href} prefetch={false} aria-current={current === link.id ? "page" : undefined}>
              <span>{link.label}</span>
            </Link>
          ))}
        </nav>
        <div className={styles.railTools}>
          <RouteAction href="/app">Open app</RouteAction>
          <ThemeControl />
        </div>
        {menuOpen ? (
          <nav id="public-mobile-navigation" className={styles.mobileRegister} aria-label="Mobile primary">
            {primaryLinks.map((link, index) => (
              <Link key={link.id} href={link.href} prefetch={false} aria-current={current === link.id ? "page" : undefined} onClick={() => setMenuOpen(false)}>
                <small>0{index + 1}</small>
                <span>{link.label}</span>
              </Link>
            ))}
          </nav>
        ) : null}
      </header>
    </div>
  );
}
