import { env } from "../config/environment";
import { runPhase3Automation } from "../services/phase3-automation";

export function startPhase3Automation(): () => void {
  void runPhase3Automation().catch((error) => {
    console.error("Initial Phase 3 automation run failed.", error instanceof Error ? error.name : "UnknownError");
  });
  const timer = setInterval(() => {
    void runPhase3Automation().catch((error) => {
      console.error("Phase 3 automation run failed.", error instanceof Error ? error.name : "UnknownError");
    });
  }, env.automationIntervalMs);
  return () => clearInterval(timer);
}
