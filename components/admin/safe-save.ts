"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect } from "react";

// Two ways an admin could lose a long form: the connection drops while saving,
// or a menu link is clicked before saving. Every admin form uses both of these.

/** For forms: what was typed is still on the page. */
export const SAVE_UNCONFIRMED =
  "We couldn't reach the website, so this may not have been saved. Everything you typed is still here. Check your internet connection and try again.";

const ACTION_UNCONFIRMED =
  "We couldn't reach the website, so this may not have worked. Check your internet connection, then reload the page to see.";

/**
 * Awaits a server action. No answer (lost connection, server crash) becomes an
 * ordinary failed result; uncaught, it would replace the whole page with
 * Next's error screen. A redirect() after a successful save also arrives as a
 * thrown error, so that one is passed on to Next.
 */
export async function orLost<T>(
  request: Promise<T>,
  message: string = ACTION_UNCONFIRMED,
): Promise<T | { ok: false; message: string; errors?: undefined }> {
  try {
    return await request;
  } catch (error) {
    unstable_rethrow(error);
    console.error("No answer from the server", error);
    return { ok: false, message };
  }
}

/**
 * While `dirty`, asks before leaving: reloading or closing the tab, any link
 * on this site (menu, Cancel, account) and Log out. Runs before Next's own
 * link handling. The browser's Back button can't be stopped this way.
 */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const askFirst = (e: Event) => {
      if (window.confirm("You have unsaved changes. Leave without saving?")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onClick = (e: MouseEvent) => {
      // New tabs and windows leave this page as it is.
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.origin !== window.location.origin) return;
      askFirst(e);
    };
    const onSubmit = (e: SubmitEvent) => {
      if (e.target instanceof Element && e.target.closest("#admin-sidebar")) askFirst(e);
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("click", onClick, true);
    window.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("submit", onSubmit, true);
    };
  }, [dirty]);
}
