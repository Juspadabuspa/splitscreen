// Who is looking. The name you type as your own stays in this browser, so you type it once. It's used to read your diary,
// the way any name is, and goes nowhere else. Some browsers refuse to keep things for a site (blocked cookies, an app's
// built-in browser). The name is then only known until the page closes, and everything else still works.
import { validUsername } from "./letterboxd";

const KEY = "splitscreen.you";
let you: string | null = null;

function tried(use: (store: Storage) => void): boolean {
  try { // just asking for localStorage can throw, or give null
    use(localStorage);
    return true;
  } catch {
    return false;
  }
}

tried(store => {
  const name = store.getItem(KEY);
  if (name && validUsername(name)) you = name;
});
export const remembers = tried(store => { store.setItem(`${KEY}.test`, "1"); store.removeItem(`${KEY}.test`); });

export const recall = (): string | null => you;

export function remember(name: string) {
  you = name;
  tried(store => store.setItem(KEY, name));
}

export function forget() {
  you = null;
  tried(store => store.removeItem(KEY));
}
