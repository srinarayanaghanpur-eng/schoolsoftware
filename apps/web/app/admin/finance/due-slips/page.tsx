import { redirect } from "next/navigation";

// Due Slips are managed together with Pending Dues inside /admin/finance/dues.
export default function DueSlipsRedirectPage() {
  redirect("/admin/finance/dues#due-slips");
}
