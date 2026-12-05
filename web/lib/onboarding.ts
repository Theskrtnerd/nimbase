import { useEffect, useState } from "react";
import { z } from "zod";
import { onboardingStatus } from "../../shared/skills";
import { request } from "./api";

export function useOnboarding() {
  const [data, setData] = useState<z.infer<typeof onboardingStatus>>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await request("onboarding", onboardingStatus);
        if (active) {
          setData(result);
          setError("");
        }
      } catch {
        if (active) setError("Couldn't check your agent's activity.");
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [revision]);
  return { data, error, retry: () => setRevision((value) => value + 1) };
}
