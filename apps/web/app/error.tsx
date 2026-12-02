"use client";

export default function RootError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div className="card w-full max-w-md p-8 text-center">
        <h2 className="text-lg font-extrabold text-foreground">Something went wrong</h2>
        <p className="mt-2 text-sm font-medium text-muted-foreground">
          An unexpected error occurred while loading this page.
        </p>
        {error?.digest ? (
          <p className="mt-3 break-all rounded-xl bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
            Ref: {error.digest}
          </p>
        ) : null}
        <button
          type="button"
          onClick={reset}
          className="btn-primary mt-5 w-full"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
