import { useEffect, useRef, useState } from "react";

interface Request {
  title: string;
  message: string;
  okLabel: string;
}

interface Pending extends Request {
  resolve: (ok: boolean) => void;
}

let open: ((pending: Pending) => void) | null = null;
let busy = false;

/**
 * Asks the user to confirm, in a dialog drawn by the app rather than a native alert,
 * whose Cancel button on macOS did not always respond. A request made while another
 * dialog is still up resolves to false, so a repeated shortcut can't stack a second
 * dialog behind the first.
 */
export function confirmDialog(request: Request): Promise<boolean> {
  if (!open || busy) return Promise.resolve(false);
  busy = true;
  const show = open;
  return new Promise((resolve) =>
    show({
      ...request,
      resolve: (ok) => {
        busy = false;
        resolve(ok);
      },
    }),
  );
}

/** Renders the dialogs that `confirmDialog` asks for. Mount once, at the app's root. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  /** What had focus before the dialog opened, usually a terminal, to give focus back to. */
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    open = (p) => {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPending(p);
    };
    return () => {
      open = null;
    };
  }, []);

  useEffect(() => {
    if (pending) okRef.current?.focus();
  }, [pending]);

  if (!pending) return null;

  const answer = (ok: boolean) => {
    setPending(null);
    pending.resolve(ok);
    previousFocus.current?.focus();
  };

  return (
    <div
      className="overlay overlay-center"
      onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          answer(false);
        }
      }}
    >
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
        <h2 id="confirm-title">{pending.title}</h2>
        <p id="confirm-message">{pending.message}</p>
        <footer className="sheet-footer">
          <button className="button" onClick={() => answer(false)}>
            Cancel
          </button>
          <button ref={okRef} className="button primary" onClick={() => answer(true)}>
            {pending.okLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
