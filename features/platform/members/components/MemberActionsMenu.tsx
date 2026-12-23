"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Notice } from "@/features/platform/components/platform-ui";
import { cn } from "@/lib/utils";
import styles from "./member-surface.module.css";

/** `refused` is a known business rule that changed nothing; anything unproven is `uncertain`. */
export type MemberStatusResult = { outcome: "changed" } | { outcome: "refused"; error: string } | { outcome: "uncertain" };
export type SetMemberStatus = (formData: FormData) => Promise<MemberStatusResult>;
type NextStatus = "active" | "suspended" | "cancelled";

// Members whose last status request has no proven result. Kept outside the component so closing the
// dialog or navigating within the app cannot unlock a retry; only a full reload (a fresh server read) does.
const unverifiedMembers = new Set<string>();

// The last status the server confirmed for each member. A row showing anything else may be an outdated copy
// restored by navigation, even after a fresh one was shown, so this is kept until a full reload.
const confirmedStatuses = new Map<string, NextStatus>();

const confirmations: Record<NextStatus, { title: string; description: string; submit: string; pending: string }> = {
  suspended: {
    title: "Suspend account?",
    description: "The member cannot book or check in until the account is reactivated.",
    submit: "Suspend account",
    pending: "Suspending…",
  },
  active: {
    title: "Reactivate account?",
    description: "The account becomes active again.",
    submit: "Reactivate account",
    pending: "Reactivating…",
  },
  cancelled: {
    title: "Close incomplete account?",
    description: "This is allowed only when no operational history exists and cannot be reversed here.",
    submit: "Close account",
    pending: "Closing…",
  },
};

export function MemberActionsMenu({ member, profileHref, status, canChangeStatus, canClose, setMemberStatus }: {
  member: { id: string; name: string; email: string };
  profileHref: string;
  status: NextStatus;
  canChangeStatus: boolean;
  canClose: boolean;
  setMemberStatus: SetMemberStatus;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState<NextStatus>("suspended");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<"uncertain" | "outdated" | null>(null);
  const [pending, startTransition] = useTransition();
  const copy = confirmations[next];

  /** Why `value` must not be sent from this row, or null when the row agrees with the last confirmed status. */
  function blockReason(value: NextStatus): "uncertain" | "outdated" | null {
    if (unverifiedMembers.has(member.id)) return "uncertain";
    const confirmed = confirmedStatuses.get(member.id);
    return confirmed && (confirmed !== status || confirmed === value) ? "outdated" : null;
  }

  function ask(value: NextStatus) {
    setNext(value);
    setError(null);
    setBlocked(blockReason(value));
    setOpen(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blocked) return;
    const reason = blockReason(next);
    if (reason) {
      setBlocked(reason);
      return;
    }
    const formData = new FormData(event.currentTarget);
    setError(null);
    unverifiedMembers.add(member.id);
    startTransition(async () => {
      try {
        const result = await setMemberStatus(formData);
        if (result.outcome === "changed") {
          confirmedStatuses.set(member.id, next);
          unverifiedMembers.delete(member.id);
          setOpen(false);
        } else if (result.outcome === "refused") {
          unverifiedMembers.delete(member.id);
          setError(result.error);
        } else setBlocked("uncertain");
      } catch {
        // The request may have reached the server, so do not claim that nothing changed.
        setBlocked("uncertain");
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={triggerRef} size="icon" variant="ghost" className="size-11 lg:size-8" aria-label={`Actions for ${member.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={cn(styles.scope, "w-56 [&_[role=menuitem]]:min-h-11 lg:[&_[role=menuitem]]:min-h-8")}>
          <DropdownMenuLabel className="truncate">{member.name}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild><Link href={profileHref}>Open profile</Link></DropdownMenuItem>
          <DropdownMenuItem asChild><a href={`mailto:${member.email}`}>Send email</a></DropdownMenuItem>
          {canChangeStatus && status !== "cancelled" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => ask(status === "suspended" ? "active" : "suspended")}>
                {status === "suspended" ? "Reactivate account…" : "Suspend account…"}
              </DropdownMenuItem>
              {canClose ? (
                <DropdownMenuItem onSelect={() => ask("cancelled")} className="text-[var(--member-danger-text)] focus:text-[var(--member-danger-text)]">
                  Close incomplete account…
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
        <DialogContent
          className={cn(styles.scope, "max-h-dvh overflow-y-auto sm:max-w-md")}
          onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }}
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>
              <span className="block font-medium text-foreground [overflow-wrap:anywhere]">{member.name} · {member.email}</span>
              {copy.description}
            </DialogDescription>
          </DialogHeader>
          {blocked === "outdated" ? (
            <Notice tone="warning" title="This list may be out of date">
              The last change to this account was saved, but the status shown here may be old. Reload to check the current status before changing this account again.
            </Notice>
          ) : blocked === "uncertain" ? (
            <Notice tone="warning" title="The last account change could not be confirmed">
              It may or may not have been saved. Reload to check the current status before changing this account again.
            </Notice>
          ) : error ? <Notice tone="danger">{error}</Notice> : null}
          <form onSubmit={submit}>
            <input type="hidden" name="memberId" value={member.id} />
            <input type="hidden" name="status" value={next} />
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={pending} onClick={() => setOpen(false)}>{blocked ? "Close" : "Keep as is"}</Button>
              {blocked ? (
                <Button key="reload" type="button" autoFocus className="h-11 sm:h-9" onClick={() => window.location.reload()}>Reload and check status</Button>
              ) : (
                <Button key="submit" type="submit" variant={next === "cancelled" ? "destructive" : "default"} className="h-11 sm:h-9" disabled={pending}>
                  {pending ? copy.pending : copy.submit}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
