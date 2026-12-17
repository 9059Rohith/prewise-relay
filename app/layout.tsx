import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Relay · Request desk",
  description:
    "Draft requests, review decisions, and follow the complete history.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
