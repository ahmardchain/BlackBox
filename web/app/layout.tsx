import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Rangekeeper",
  description: "An AI keeper for concentrated-liquidity positions, with guardrails, owner approvals and an on-chain decision log.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased" style={{ fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
