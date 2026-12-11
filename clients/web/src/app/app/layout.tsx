import type { ReactNode } from "react";
import { accountServiceConfigured } from "@/lib/auth-proxy";
import { fundConfig } from "@/lib/fund/config";
import { SiteWalletProvider } from "@/lib/wallet-provider";
import { AppShell } from "./_shell/app-shell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SiteWalletProvider>
      <AppShell accountConfigured={accountServiceConfigured()} fundingOffered={"config" in fundConfig()}>{children}</AppShell>
    </SiteWalletProvider>
  );
}
