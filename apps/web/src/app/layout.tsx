import type { Metadata } from "next";
import { VaultProvider } from "@/context/VaultContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "TRIOVAULT — Private Cloud Storage",
  description: "High-performance private cloud storage platform exclusively for three authorized members.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <VaultProvider>{children}</VaultProvider>
      </body>
    </html>
  );
}
