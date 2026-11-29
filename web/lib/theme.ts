import { useSyncExternalStore } from "react";

const key = "nimbase-theme";
function subscribe(update: () => void) {
  window.addEventListener(key, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(key, update);
    window.removeEventListener("storage", update);
  };
}
function currentChoice() {
  const choice = localStorage.getItem(key);
  return choice === "light" || choice === "dark" ? choice : "system";
}
export function useTheme() {
  return useSyncExternalStore(subscribe, currentChoice);
}
export function setTheme(choice: string) {
  if (choice !== "system" && choice !== "light" && choice !== "dark") return;
  localStorage.setItem(key, choice);
  window.dispatchEvent(new Event(key));
}
