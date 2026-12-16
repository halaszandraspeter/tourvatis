"use client";

import { useCallback, useSyncExternalStore } from "react";
import { dropPopupEntry, forgetPopupEntry, pushPopupEntry, type Entry } from "@/components/use-dialog";

/*
 * The header's "me" menu and the "Több" menu share one slot: opening one closes the other.
 * While either is open there is one history entry, so the back button just closes the menu.
 */
type MenuId = "me" | "more";
let current: MenuId | null = null;
let entry: Entry | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(next: MenuId | null) {
  current = next;
  emit();
}

function openMenu(id: MenuId) {
  // Switching menus keeps the same history entry.
  if (!entry) entry = pushPopupEntry(() => {
    entry = null;
    set(null);
  });
  set(id);
}

/** Close; `then` runs once the history entry is gone (e.g. to navigate). */
function closeMenu(then?: () => void) {
  const e = entry;
  entry = null;
  set(null);
  if (e) dropPopupEntry(e, then);
  else then?.();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useMenu(id: MenuId) {
  const open = useSyncExternalStore(
    subscribe,
    () => current === id,
    () => false,
  );
  const toggle = useCallback(() => (current === id ? closeMenu() : openMenu(id)), [id]);
  const close = useCallback((then?: () => void) => {
    if (current === id) closeMenu(then);
    else then?.();
  }, [id]);
  return { open, toggle, close };
}

/**
 * Navigate away while a menu may be open: the new page replaces the menu's history entry (same
 * URL as the page under it), so "back" returns to that page. No waiting for history.back().
 */
export function navigateFromMenu(href: string, router: { push: (h: string) => void; replace: (h: string) => void }) {
  const e = entry;
  entry = null;
  set(null);
  if (e) {
    forgetPopupEntry(e);
    router.replace(href);
  } else router.push(href);
}

/** For links outside the menus (tabs, brand): handle the click when a menu is open. */
export function useCloseMenusThen() {
  return useCallback((e: { preventDefault: () => void }, href: string, router: { push: (h: string) => void; replace: (h: string) => void }) => {
    if (!current) return;
    e.preventDefault();
    navigateFromMenu(href, router);
  }, []);
}
