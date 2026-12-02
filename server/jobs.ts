import { randomUUID } from "node:crypto";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext, PluginSettings } from "@getpaseo/plugin/server";
import type { FinishIntent, resultRpc, transcribeRpc } from "../shared/rpc";
import { type VoicePromptSettings, voicePromptSettings } from "../shared/settings";
import { type JobRow, kTimelineKind, kTimelineVersion } from "../shared/timeline";
import { fetchRecentMessages } from "./context";
import { formatContext } from "./prompt";
import { checkReadiness, testConnection, transcribe } from "./transcribe";

// Derived from the SDK so the daemon's production install needs no client package.
type PaseoApi = PluginHandlerContext["paseo"];
type Settings = PluginSettings<typeof voicePromptSettings.schema>;
type Result = RpcOutput<typeof resultRpc>;

interface Job {
  /** The agent whose timeline shows this job, if any. */
  rowAgentId: string | null;
  row: JobRow;
  result: Result;
  /** Resolves waiting result requests once the job settles. */
  waiters: Set<() => void>;
}

interface Readiness {
  ready: boolean;
  detail: string;
  checkedAt: number;
}

// A passing check is trusted for a while; a failing one is retried sooner so
// fixing the endpoint does not require touching settings.
const kReadyTtlMillis = 10 * 60_000;
const kNotReadyTtlMillis = 30_000;

// A client that went to the background collects its result when it returns.
const kResultTtlMillis = 10 * 60_000;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class VoicePromptJobs {
  // Jobs live in memory only: a daemon restart loses results not yet
  // collected, and the client reports that as a failure.
  private readonly jobs = new Map<string, Job>();

  private readiness: Readiness | null = null;
  private pendingReadiness: Promise<Readiness> | null = null;

  constructor(private readonly settings: Settings) {
    // Any settings change may fix or break the chain.
    settings.subscribe(() => {
      this.readiness = null;
    });
  }

  async checkReadiness(refresh: boolean): Promise<Readiness> {
    const cached = this.readiness;
    const ttl = cached?.ready ? kReadyTtlMillis : kNotReadyTtlMillis;
    if (!refresh && cached && Date.now() - cached.checkedAt < ttl) return cached;
    this.pendingReadiness ??= (async () => {
      try {
        await checkReadiness(await this.readSettings());
        return { ready: true, detail: "", checkedAt: Date.now() };
      } catch (error) {
        return { ready: false, detail: describe(error), checkedAt: Date.now() };
      }
    })().then((result) => {
      this.readiness = result;
      this.pendingReadiness = null;
      return result;
    });
    return this.pendingReadiness;
  }

  private async readSettings(): Promise<VoicePromptSettings> {
    const state = await this.settings.read();
    if (state.status !== "ready") throw new Error(`Invalid settings: ${state.error}`);
    return state.values;
  }

  // Inserted and sent text needs no row: it is in the composer or the chat.
  // Rows keep only what would otherwise be lost: discarded text and errors.
  private async publish(paseo: PaseoApi, jobId: string, job: Job): Promise<void> {
    if (!job.rowAgentId) return;
    if (job.row.state !== "discarded" && job.row.state !== "failed") return;
    await paseo.agents.ref(job.rowAgentId).timeline.append({
      type: "plugin",
      id: jobId,
      kind: kTimelineKind,
      version: kTimelineVersion,
      data: job.row,
    });
  }

  async submit(input: RpcInput<typeof transcribeRpc>, paseo: PaseoApi) {
    const settings = await this.readSettings();
    const mode = input.intent;
    if (mode === "send" && !input.agentId) throw new Error("Sending needs a running agent");
    const jobId = randomUUID();
    const job: Job = {
      rowAgentId: input.agentId ?? null,
      row: {
        jobId,
        state: "transcribing",
        durationMillis: input.durationMillis,
        raw: "",
        text: "",
        error: "",
      },
      result: { status: "pending", raw: "", text: "", error: "" },
      waiters: new Set(),
    };
    this.jobs.set(jobId, job);
    // Transcription can take a while; the client may disconnect meanwhile.
    void this.run(jobId, job, input, settings, mode, paseo);
    return { jobId };
  }

  private async run(
    jobId: string,
    job: Job,
    input: RpcInput<typeof transcribeRpc>,
    settings: VoicePromptSettings,
    mode: FinishIntent,
    paseo: PaseoApi,
  ): Promise<void> {
    try {
      const context = input.agentId
        ? await fetchRecentMessages(paseo, input.agentId, settings.contextTurns)
            .then((messages) => formatContext(messages, settings.contextMaxChars))
            .catch((error) => {
              console.warn(`[tidy-voice-prompt] context unavailable: ${describe(error)}`);
              return "";
            })
        : "";
      const started = Date.now();
      const { raw, message } = await transcribe(
        settings,
        { base64: input.audioBase64, format: input.audioFormat },
        {
          conversation: context,
          draft: input.promptContext,
          intent: mode === "send" ? "send" : "insert",
        },
      );
      console.log(
        `[tidy-voice-prompt] job=${jobId} mode=${mode} audioMs=${Math.round(input.durationMillis)} ` +
          `contextChars=${context.length} draftChars=${input.promptContext.length} ` +
          `modelMs=${Date.now() - started} chars=${message.length}`,
      );
      job.row = { ...job.row, raw, text: message };
      if (!message) {
        job.row.state = "empty";
        job.result = { status: "empty", raw, text: "", error: "" };
      } else if (mode === "send" && input.agentId) {
        await paseo.agents.ref(input.agentId).send(message, { activeTurnBehavior: "steer" });
        job.row.state = "sent";
        job.result = { status: "sent", raw, text: message, error: "" };
      } else if (mode === "discard") {
        job.row.state = "discarded";
        job.result = { status: "discarded", raw, text: message, error: "" };
      } else {
        job.row.state = "composed";
        job.result = { status: "ready", raw, text: message, error: "" };
      }
    } catch (error) {
      console.error(`[tidy-voice-prompt] job=${jobId} failed: ${describe(error)}`);
      job.row = { ...job.row, state: "failed", error: describe(error) };
      job.result = { status: "failed", raw: job.row.raw, text: "", error: describe(error) };
      this.readiness = null;
    }
    for (const wake of job.waiters) wake();
    job.waiters.clear();
    setTimeout(() => this.jobs.delete(jobId), kResultTtlMillis).unref?.();
    await this.publish(paseo, jobId, job).catch((error) =>
      console.error(`[tidy-voice-prompt] job=${jobId} could not update its row: ${describe(error)}`),
    );
  }

  /** Returns the result once settled, or "pending" after `waitMillis`. */
  async result(input: RpcInput<typeof resultRpc>): Promise<Result> {
    const job = this.jobs.get(input.jobId);
    if (!job) {
      return {
        status: "failed",
        raw: "",
        text: "",
        error: "The transcription was lost, possibly because the daemon restarted",
      };
    }
    if (job.result.status === "pending" && input.waitMillis > 0) {
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer);
          job.waiters.delete(wake);
          resolve();
        };
        const timer = setTimeout(wake, input.waitMillis);
        job.waiters.add(wake);
      });
    }
    return job.result;
  }

  async test() {
    const readiness = await this.checkReadiness(true);
    if (!readiness.ready) return { ok: false, detail: readiness.detail };
    try {
      return { ok: true, detail: await testConnection(await this.readSettings()) };
    } catch (error) {
      return { ok: false, detail: describe(error) };
    }
  }
}
