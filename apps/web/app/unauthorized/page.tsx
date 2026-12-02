"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { useAuth } from "@/components/AuthProvider";

export default function UnauthorizedPage() {
  const router = useRouter();
  const { signOutAndClear } = useAuth();

  async function backToLogin() {
    await signOutAndClear();
    router.replace("/login?loggedOut=1");
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
      <div className="card max-w-md p-6 text-center">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-muted-foreground">NarayanaOS</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Unauthorized</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your account does not have access to this area.</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="btn-secondary">
            Go to home
          </Link>
          <button type="button" className="btn-primary" onClick={() => void backToLogin()}>
            Back to login
          </button>
        </div>
        <p className="mt-5 text-xs font-medium text-muted-foreground">© 2026 {SCHOOL_CONTACT.name} · Powered by NarayanaOS</p>
      </div>
    </main>
  );
}
