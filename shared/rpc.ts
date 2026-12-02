import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// Base64 grows by 4/3, so this admits roughly 7.5 MB of audio: about 30
// minutes at the 32 kbit/s the recorder uses.
const kMaxAudioBase64Length = 10 * 1024 * 1024;

/** Longest stretch of existing composer text sent along as context. */
export const kMaxPromptContextChars = 4000;

/** Longest typed prompt a "send" folds into the spoken message. */
export const kMaxPromptChars = 100_000;

/** What finishing a recording does with its text. */
export const finishIntents = ["insert", "send", "discard"] as const;
export type FinishIntent = (typeof finishIntents)[number];

/**
 * The daemon gives a plugin request 30 seconds, so a result wait must end
 * well before that; the client asks again until the job settles.
 */
export const kMaxResultWaitMillis = 20_000;

/** Starts a transcription job; the result is collected with `resultRpc`. */
export const transcribeRpc = defineRpc({
  name: "voice-prompt.transcribe",
  input: z.object({
    audioBase64: z.string().min(1).max(kMaxAudioBase64Length),
    /** Value for the OpenAI `input_audio.format` field, e.g. "mp4" or "webm". */
    audioFormat: z.string().min(1),
    durationMillis: z.number().nonnegative(),
    /**
     * The running agent the recording is for, when known: its recent
     * conversation helps spelling, and its timeline gets a row.
     */
    agentId: z.string().min(1).optional(),
    /**
     * "insert" returns the spoken part only, to append in the composer.
     * "send" folds `promptContext` and the speech into one message and sends
     * it to `agentId`, which is then required. "discard" transcribes as
     * "insert" but only records the text, in a timeline row of `agentId`, so
     * a mistaken discard can be recovered.
     */
    intent: z.enum(finishIntents).default("insert"),
    /**
     * Text already in the composer. For "insert" it is context only and
     * never rewritten; for "send" it is the start of the message.
     */
    promptContext: z.string().max(kMaxPromptChars).default(""),
  }),
  output: z.object({ jobId: z.string() }),
});

export const resultStatuses = ["pending", "ready", "sent", "discarded", "empty", "failed"] as const;

/** Waits briefly for a job; "pending" means ask again. */
export const resultRpc = defineRpc({
  name: "voice-prompt.result",
  input: z.object({
    jobId: z.string().min(1),
    waitMillis: z.number().int().min(0).max(kMaxResultWaitMillis).default(kMaxResultWaitMillis),
  }),
  output: z.object({
    status: z.enum(resultStatuses),
    raw: z.string().default(""),
    /** Tidied text: to insert ("ready"), sent ("sent"), or kept ("discarded"). */
    text: z.string().default(""),
    error: z.string().default(""),
  }),
});

export const testConnectionRpc = defineRpc({
  name: "voice-prompt.test",
  input: z.object({}),
  output: z.object({ ok: z.boolean(), detail: z.string() }),
});

/** Whether a recording would succeed, so clients can refuse before recording. */
export const readinessRpc = defineRpc({
  name: "voice-prompt.readiness",
  input: z.object({ refresh: z.boolean().default(false) }),
  output: z.object({ ready: z.boolean(), detail: z.string(), checkedAt: z.number() }),
});
