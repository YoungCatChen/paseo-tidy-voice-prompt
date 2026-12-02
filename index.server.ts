import type { PluginServerContext } from "@getpaseo/plugin/server";
import { VoicePromptJobs } from "./server/jobs";
import { readinessRpc, resultRpc, testConnectionRpc, transcribeRpc } from "./shared/rpc";
import { voicePromptSettings } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
  const jobs = new VoicePromptJobs(server.registerSettings(voicePromptSettings));
  server.handle(transcribeRpc, (input, { paseo }) => jobs.submit(input, paseo));
  server.handle(resultRpc, (input) => jobs.result(input));
  server.handle(testConnectionRpc, () => jobs.test());
  server.handle(readinessRpc, ({ refresh }) => jobs.checkReadiness(refresh));
  return () => {};
}
