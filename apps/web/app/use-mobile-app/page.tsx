import type { Metadata } from "next";
import { UseMobileAppClient } from "./UseMobileAppClient";

export const metadata: Metadata = {
  title: "Use the NarayanaOS mobile app",
  description: "Driver accounts and mobile tools run in the NarayanaOS mobile app.",
  robots: { index: false, follow: false }
};

export default function UseMobileAppPage() {
  return <UseMobileAppClient />;
}
