import type { FailureCode } from "../shared/schema";

/** An expected failure that should be shown to the user as-is (never a guess). */
export class AnalysisError extends Error {
  constructor(
    public code: FailureCode,
    message: string,
    public details?: string,
  ) {
    super(message);
  }
}
