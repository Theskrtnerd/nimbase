import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
const merge = extendTailwindMerge({
  extend: { theme: { text: ["caption", "label", "body", "lead", "title"] } },
});
export function cn(...values: ClassValue[]) {
  return merge(clsx(values));
}
