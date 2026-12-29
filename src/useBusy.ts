import { useRef, useState } from "react";

/**
 * Guards a mutation against double submission: the second call while one is
 * in flight returns immediately, and `busy` disables the triggering button.
 * The error state lives in the page (it renders the ErrorBanner); the
 * wrapper passes the error through so the page still formats it.
 */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return { busy, run };
}
