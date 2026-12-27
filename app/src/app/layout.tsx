import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stoa · 本地个人财务与投资复盘看板",
  description: "Local-first deterministic personal finance and investment review dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
