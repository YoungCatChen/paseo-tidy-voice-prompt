import { z } from "zod";

export const kTimelineKind = "voice-prompt";
export const kTimelineVersion = 1;

// "review" and "discarded" come from versions with a review step; rows saved
// then still render, read-only.
export const jobStates = [
  "transcribing",
  "composed",
  "review",
  "sent",
  "discarded",
  "empty",
  "failed",
] as const;

/** Payload of the plugin-owned timeline row that tracks one recording. */
export const jobRowSchema = z.object({
  // Renderers do not receive the row's own id, so it is repeated here.
  jobId: z.string(),
  state: z.enum(jobStates),
  durationMillis: z.number(),
  /** Verbatim transcript, kept so the user can audit the tidied message. */
  raw: z.string().default(""),
  /**
   * Tidied message. For "sent" it is what was sent; for "composed" it is
   * what was handed to the composer, which the user may have edited since.
   */
  text: z.string().default(""),
  error: z.string().default(""),
});

export type JobRow = z.output<typeof jobRowSchema>;
