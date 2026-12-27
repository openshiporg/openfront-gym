"use client";

import { useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { requestFormReset } from "react-dom";
import { Button } from "@/components/ui/button";
import { Notice } from "@/features/platform/components/platform-ui";
import type { RosterActionResult } from "../actions/rosters";

/** A refusal shows the server's reason; a lost answer may have been saved, so it only offers a fresh read. */
export function RosterActionNotice({ result, className, autoFocus = true }: { result: RosterActionResult | null; className?: string; autoFocus?: boolean }) {
  if (!result || result.status === "saved") return null;
  if (result.status === "refused") return <Notice tone="danger" className={className}>{result.message}</Notice>;
  return (
    <Notice
      tone="warning"
      role="alert"
      className={className}
      title="This change could not be confirmed"
      action={<Button type="button" size="sm" variant="outline" autoFocus={autoFocus} onClick={() => window.location.reload()}>Reload roster</Button>}
    >
      It may already be saved. Reload the roster and check before trying again.
    </Notice>
  );
}

/**
 * One roster command with its answer beside it. What was typed stays after a refusal.
 * `version` is the saved state the form was drawn from; an answer about an older one is dropped.
 */
export function RosterActionForm({ action, version, className, noticeClassName, children }: {
  action: (formData: FormData) => Promise<RosterActionResult>;
  version: string;
  className?: string;
  noticeClassName?: string;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const restore = useRef<HTMLElement | null>(null);
  const [answer, setAnswer] = useState<{ version: string; result: RosterActionResult } | null>(null);
  const [pending, startTransition] = useTransition();
  const result = answer?.version === version ? answer.result : null;

  // Disabling the fieldset can drop keyboard focus. Don't pull it back from another control.
  useLayoutEffect(() => {
    if (pending || !restore.current) return;
    const previous = restore.current;
    restore.current = null;
    if (document.activeElement !== document.body && document.activeElement !== previous) return;
    if (result?.status === "unknown") form.current?.querySelector<HTMLButtonElement>('button[type="button"]')?.focus();
    else if (form.current?.contains(previous)) previous.focus();
  }, [pending, result]);

  const send = (formData: FormData) => {
    // `pending` lasts until the refreshed roster is on screen; the ref covers a second click before it is drawn.
    if (sending.current || pending || result?.status === "unknown") return;
    sending.current = true;
    const active = form.current?.ownerDocument?.activeElement;
    restore.current = active && form.current?.contains(active) && active instanceof HTMLElement ? active : null;
    setAnswer(null);
    startTransition(async () => {
      // A request that fails on the way may still have reached the server.
      const next = await action(formData).catch((): RosterActionResult => ({ status: "unknown" }));
      sending.current = false;
      startTransition(() => {
        setAnswer({ version, result: next });
        if (next.status === "saved" && form.current) requestFormReset(form.current);
      });
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send(new FormData(event.currentTarget));
  };

  return (
    <div className="contents">
      <form ref={form} action={send} onSubmit={submit} aria-busy={pending} className={className}>
        <fieldset disabled={pending || result?.status === "unknown"} className="contents">{children}</fieldset>
        {!pending && <RosterActionNotice result={result} className={noticeClassName} autoFocus={false} />}
      </form>
      {/* Keep the live region outside the busy subtree so the pending update can be announced. */}
      {pending && <span role="status" className={noticeClassName}>Saving…</span>}
    </div>
  );
}
