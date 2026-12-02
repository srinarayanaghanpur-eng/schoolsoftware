import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
      <div className="card w-full max-w-md p-8 text-center">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">404 · Not Found</p>
        <h1 className="mt-2 text-2xl font-extrabold text-foreground">Page not found</h1>
        <p className="mt-2 text-sm font-medium text-muted-foreground">
          The page or record you requested could not be found or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/admin/dashboard" className="btn-primary">
            Go to dashboard
          </Link>
          <Link href="/" className="btn-secondary">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
