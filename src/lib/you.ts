// Who is looking. The name you type as your own stays in this browser, so you type it once. It's used to read your diary,
// the way any name is, and goes nowhere else. Some browsers refuse to keep things for a site (blocked cookies, an app's
// built-in browser). The name is then only known until the page closes, and everything else still works.
import { validUsername } from "./letterboxd";

const KEY = "splitscreen.you";

function tried<T>(use: (store: Storage) => T): T | undefined {
  try { // just asking for localStorage can throw, or give null
    return use(localStorage);
  } catch {
    return undefined;
  }
}

function kept(): string | null {
  const name = tried(store => store.getItem(KEY));
  return name && validUsername(name) ? name : null;
}

let you = kept();
export const remembers = tried(store => { store.setItem(`${KEY}.test`, "1"); store.removeItem(`${KEY}.test`); return true; }) ?? false;

export const recall = (): string | null => you;
// Another page of this site has changed or forgotten the name since this one was opened.
export const outdated = (): boolean => remembers && kept() !== you;

export function remember(name: string) {
  you = name;
  tried(store => store.setItem(KEY, name));
}

export function forget() {
  you = null;
  tried(store => store.removeItem(KEY));
}
