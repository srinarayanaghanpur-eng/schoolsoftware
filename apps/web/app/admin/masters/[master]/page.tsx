import { notFound, redirect } from "next/navigation";
import { MasterCrudPage } from "@/components/MasterCrudPage";
import { getMasterConfig } from "@/lib/masterConfig";

export default function MasterPage({ params }: { params: { master: string } }) {
  // Bank accounts are managed in the full Bank Book module (/admin/finance/banking).
  if (params.master === "bank-accounts") {
    redirect("/admin/finance/banking");
  }
  const config = getMasterConfig(params.master);
  if (!config) notFound();
  return <MasterCrudPage config={config} />;
}
