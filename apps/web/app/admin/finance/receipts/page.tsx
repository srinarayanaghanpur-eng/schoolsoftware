import { redirect } from "next/navigation";

// Fee receipt management and cancellation live on Collect Fee / Payments (/admin/payments).
export default function FinanceReceiptsRedirectPage() {
  redirect("/admin/payments");
}
