"use client";

import { useCallback, useEffect, useRef } from "react";

/*
 * Popups and the history: each open popup owns one history entry, so the phone's back button
 * (or back swipe) closes the top popup instead of leaving the page. We keep our own stack of
 * open popups rather than marking history.state, because Next.js rewrites the current entry's
 * state after server actions.
 */
export type Entry = { closeSilently: () => void };
const stack: Entry[] = [];
/** Callbacks waiting for the popstate caused by our own history.back()/go(). */
const pending: (() => void)[] = [];
let listening = false;

/** While a popup is open, stop Chrome's pull-to-refresh (dragging a sheet down mustn't reload). */
function syncOverscroll() {
  const v = stack.length ? "none" : "";
  document.documentElement.style.overscrollBehaviorY = v;
  document.body.style.overscrollBehaviorY = v;
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", () => {
    const fn = pending.shift();
    if (fn) {
      syncOverscroll();
      return fn();
    }
    stack.pop()?.closeSilently();
    syncOverscroll();
  });
}

/**
 * For overlays that aren't <dialog>s (the header and "Több" menus): take a history entry so
 * the back button closes the overlay. `closeSilently` runs when back is pressed.
 */
export function pushPopupEntry(closeSilently: () => void): Entry {
  listen();
  const e: Entry = { closeSilently };
  stack.push(e);
  syncOverscroll();
  window.history.pushState({ tvPopup: stack.length }, "");
  return e;
}

/** Closed by the app (not by back): give the entry back, then run `then`. */
export function dropPopupEntry(e: Entry, then?: () => void) {
  const i = stack.indexOf(e);
  if (i < 0) return then?.();
  stack.splice(i, 1);
  syncOverscroll();
  pending.push(() => then?.());
  window.history.back();
}

/**
 * The app is about to navigate with router.replace() from inside an overlay: forget the entry
 * without going back (the replace takes its place in the history).
 */
export function forgetPopupEntry(e: Entry) {
  const i = stack.indexOf(e);
  if (i >= 0) stack.splice(i, 1);
  syncOverscroll();
}

/** How many popups are open. */
export const openPopups = () => stack.length;

/** Close every open popup, then run `then` once the history is back on the page itself. */
export function closeAllPopups(then: () => void) {
  const n = stack.length;
  if (!n) return then();
  for (const e of stack.splice(0)) e.closeSilently();
  syncOverscroll();
  pending.push(then);
  window.history.go(-n);
}

/**
 * Shared behaviour for popups (native <dialog>): history entry per popup (back closes it),
 * swipe down to close on touch screens, and `close(then)` that runs `then` once the history
 * entry is gone (e.g. before navigating away).
 */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const entry = useRef<Entry | null>(null);
  const silent = useRef(false);
  const afterClose = useRef<(() => void) | null>(null);

  useEffect(() => {
    listen();
    const d = ref.current;
    if (!d) return;
    const onClose = () => {
      const then = afterClose.current;
      afterClose.current = null;
      if (silent.current) {
        // Closed by back / closeAllPopups: the history entry is already gone.
        silent.current = false;
        then?.();
        return;
      }
      // Closed by X / Esc / save: take our entry off the history first.
      const e = entry.current;
      entry.current = null;
      const i = e ? stack.indexOf(e) : -1;
      if (i >= 0) {
        stack.splice(i, 1);
        syncOverscroll();
        pending.push(() => then?.());
        window.history.back();
      } else then?.();
    };
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  const open = useCallback(() => {
    const d = ref.current;
    if (!d || d.open) return;
    // Opening must never move the page underneath (some phones scroll to the dialog's place).
    const box = document.querySelector<HTMLElement>("[data-scroller]") ?? document.documentElement;
    const y = box.scrollTop;
    const keep = () => {
      if (box.scrollTop !== y) box.scrollTo({ top: y, behavior: "instant" });
    };
    d.showModal();
    keep();
    requestAnimationFrame(keep);
    const e: Entry = {
      closeSilently: () => {
        entry.current = null;
        if (d.open) {
          silent.current = true;
          d.close();
        }
      },
    };
    entry.current = e;
    stack.push(e);
    syncOverscroll();
    window.history.pushState({ tvPopup: stack.length }, "");
  }, []);

  const close = useCallback((then?: () => void) => {
    afterClose.current = then ?? null;
    ref.current?.close();
  }, []);

  // Swipe down on the handle / title bar to close (that bar has touch-action: none, so the
  // browser doesn't scroll or refresh the page underneath).
  // The sheet follows the finger 1:1: its transform transition is off while dragging (with it on,
  // every move started a new 150 ms animation and the sheet trailed behind), and one frame is
  // drawn per screen refresh however many touch events arrive.
  const startY = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    startY.current = e.touches[0].clientY;
    if (ref.current) ref.current.style.transition = "none";
  }, []);
  const onTouchMove = useCallback((e: React.TouchEvent<HTMLElement>) => {
    if (startY.current == null || !ref.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (ref.current) ref.current.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
    });
  }, []);
  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const d = ref.current;
      if (startY.current == null || !d) return;
      const dy = e.changedTouches[0].clientY - startY.current;
      startY.current = null;
      if (frame.current != null) cancelAnimationFrame(frame.current);
      frame.current = null;
      // Back on: letting go snaps the sheet back smoothly (or it closes).
      d.style.transition = "";
      d.style.transform = "";
      if (dy > 70 && e.type !== "touchcancel") close();
    },
    [close],
  );

  /** Callback ref for the <dialog>. */
  const attach = useCallback((el: HTMLDialogElement | null) => {
    ref.current = el;
  }, []);
  /** The <dialog> element (in effects and event handlers only). */
  const element = useCallback(() => ref.current, []);

  return { attach, element, open, close, onTouchStart, onTouchMove, onTouchEnd };
}

/** Popup frame classes: a bottom sheet on phones, a centred card on bigger screens. */
export const DIALOG_CLASS =
  "m-auto w-[min(32rem,calc(100vw-1.5rem))] overscroll-contain rounded-2xl border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/60 transition-transform max-sm:mb-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none";

/** The draggable top bar of a sheet: grab handle (phones) + title. */
export const SHEET_BAR = "touch-none select-none";
