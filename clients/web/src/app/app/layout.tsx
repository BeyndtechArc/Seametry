import type { ReactNode } from "react";
import { connection } from "next/server";
import { accountServiceConfigured } from "@/lib/auth-proxy";
import { fundConfig } from "@/lib/fund/config";
import { SiteWalletProvider } from "@/lib/wallet-provider";
import { AppShell } from "./_shell/app-shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Every page here is served under a nonce (src/proxy.ts), which a page
  // rendered at build time would share between all its visitors.
  await connection();
  return (
    <SiteWalletProvider>
      <AppShell accountConfigured={accountServiceConfigured()} fundingOffered={"config" in fundConfig()}>{children}</AppShell>
    </SiteWalletProvider>
  );
}
