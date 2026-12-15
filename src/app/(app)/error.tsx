"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown instead of a page (or a hanging save) when something fails on the server. */
export default function Error({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center" data-testid="error-boundary">
      <span className="flex size-12 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Valami elakadt</h2>
        <p className="text-sm text-muted-foreground">
          A művelet nem sikerült. A már elmentett változások megmaradnak, próbáld újra.
        </p>
        {error.digest && <p className="font-mono text-xs text-muted-foreground">Hibakód: {error.digest}</p>}
      </div>
      <Button onClick={() => unstable_retry()}>
        <RotateCcw /> Újrapróbálás
      </Button>
    </div>
  );
}
