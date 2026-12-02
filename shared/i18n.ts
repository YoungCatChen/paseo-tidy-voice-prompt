// UI strings for the two supported languages. English is the fallback for any
// other locale. Keys are grouped by surface so a missing translation is easy to
// spot in review; the `satisfies` check makes every key mandatory in zh-CN.

const en = {
  "record.start": "Speak a prompt",
  "record.startHint": "Speak a prompt (transcribe and tidy)",
  "record.label": "Rec",
  "record.recording": "Recording",
  "record.recordingElapsed": "Recording {elapsed}. Choose how to finish",
  "record.transcribing": "Transcribing…",
  "record.toInput": "→ input",
  "record.toSend": "→ send",
  "record.transcribingInto": "Transcribing into input…",
  "record.transcribingSend": "Transcribing and sending…",
  "record.failedLabel": "Failed",
  "record.elsewhere": "A recording is running in another composer",
  "record.blocked": "Voice prompt is not set up",
  "record.blockedDetail": "Voice prompt is not ready: {detail}. Check Settings → Plugins → Tidy Voice Prompt.",

  "recorder.unavailable": "Recording is not available on this client: {detail}",
  "recorder.permissionDenied": "Microphone permission denied",
  "recorder.noFile": "The recorder produced no audio file",
  "recorder.tooShort": "Recording was too short and has been discarded",

  "finish.insert": "Transcribe into input",
  "finish.send": "Transcribe and send",
  "finish.discard": "Discard recording",
  "finish.cannotSend": "This composer has no running agent to send to; transcribe into the input instead.",

  "result.empty": "No speech recognized",
  "result.failed": "Voice prompt failed: {detail}",

  "insert.gone": "The composer for this voice prompt is gone. Use “Insert last voice prompt” in a composer to recover it.",
  "insert.offscreen": "The composer was no longer on screen. Use “Insert last voice prompt” to recover the text.",
  "insert.failed": "Could not put the voice prompt in the composer: {detail}",

  "pending.label": "Voice text",
  "pending.title": "A voice prompt is waiting to be inserted",
  "pending.insert": "Insert last voice prompt",
  "pending.discard": "Discard last voice prompt",

  "row.transcribing": "Transcribing a {seconds}s recording…",
  "row.composed": "Voice prompt put in the composer",
  "row.reviewExpired": "Voice prompt awaiting review (no longer actionable)",
  "row.sent": "Sent voice prompt",
  "row.discarded": "Discarded voice prompt",
  "row.copy": "Copy text",
  "row.copied": "Copied",
  "row.copyFailed": "Could not copy. Expand the row, select the text, and copy it.",
  "row.empty": "No speech recognized; nothing was inserted or sent",
  "row.failed": "Voice prompt failed",
  "row.raw": "Verbatim transcript",

  "settings.title": "Settings",
  "settings.model.section": "Model",
  "settings.model.baseUrl": "Base URL",
  "settings.model.baseUrlHint": "OpenAI-compatible endpoint; /chat/completions is appended",
  "settings.model.model": "Model",
  "settings.model.modelHint": "Must accept audio input",
  "settings.auth.section": "Authentication",
  "settings.auth.mode": "API key source",
  "settings.auth.none": "None",
  "settings.auth.key": "API key",
  "settings.auth.command": "Key helper command",
  "settings.auth.apiKey": "API key",
  "settings.auth.apiKeyHint":
    "Stored in plain text on the daemon host and readable by every connected client",
  "settings.auth.command.label": "Command",
  "settings.auth.command.hint":
    "Runs in a shell on the daemon host; its standard output is the key",
  "settings.auth.ttl": "Cache key for (seconds)",
  "settings.auth.ttlHint": "0 runs the command for every recording",
  "settings.auth.headers": "Extra headers",
  "settings.auth.headersHint": "One per line as Name: value",
  "settings.context.section": "Context",
  "settings.context.turns": "Recent turns",
  "settings.context.turnsHint": "Earlier messages sent along to help spell names right",
  "settings.context.maxChars": "Context size limit (characters)",
  "settings.behavior.section": "Behavior",
  "settings.behavior.prompt": "Extra prompt instructions",
  "settings.behavior.language": "Plugin language",
  "settings.behavior.languageSystem": "Follow Paseo",
  "settings.saved": "Saved",
  "settings.test": "Test connection",
  "settings.testing": "Testing…",
  "settings.invalidNumber": "Enter a whole number",
  "settings.invalidHeaders": "Each line must look like Name: value",
  "settings.loadFailed": "Could not load settings: {error}",
};

export type MessageKey = keyof typeof en;

const zhCN = {
  "record.start": "用语音说一条 prompt",
  "record.startHint": "用语音说一条 prompt（转写并整理）",
  "record.label": "录音",
  "record.recording": "录音中",
  "record.recordingElapsed": "录音中 {elapsed}，选择如何结束",
  "record.transcribing": "转写中…",
  "record.toInput": "→ 输入框",
  "record.toSend": "→ 发送",
  "record.transcribingInto": "正在转写到输入框…",
  "record.transcribingSend": "正在转写并发送…",
  "record.failedLabel": "失败",
  "record.elsewhere": "另一个输入框正在录音",
  "record.blocked": "语音 prompt 尚未配置好",
  "record.blockedDetail": "语音 prompt 暂不可用：{detail}。请检查 设置 → 插件 → Tidy Voice Prompt。",

  "recorder.unavailable": "此客户端无法录音：{detail}",
  "recorder.permissionDenied": "没有麦克风权限",
  "recorder.noFile": "录音没有生成音频文件",
  "recorder.tooShort": "录音太短，已丢弃",

  "finish.insert": "转写到输入框",
  "finish.send": "转写并发送",
  "finish.discard": "丢弃录音",
  "finish.cannotSend": "这个输入框没有可发送的运行中 agent，请改用“转写到输入框”。",

  "result.empty": "没有识别到语音",
  "result.failed": "语音 prompt 处理失败：{detail}",

  "insert.gone": "这条语音 prompt 对应的输入框已不存在。可在输入框里用“插入上一条语音 prompt”找回。",
  "insert.offscreen": "输入框已不在屏幕上。可用“插入上一条语音 prompt”找回文字。",
  "insert.failed": "无法把语音 prompt 放进输入框：{detail}",

  "pending.label": "语音文字",
  "pending.title": "有一条语音 prompt 等待插入",
  "pending.insert": "插入上一条语音 prompt",
  "pending.discard": "丢弃上一条语音 prompt",

  "row.transcribing": "正在转写 {seconds} 秒的录音…",
  "row.composed": "语音 prompt 已放进输入框",
  "row.reviewExpired": "语音 prompt 待确认（已失效）",
  "row.sent": "已发送语音 prompt",
  "row.discarded": "已丢弃的语音 prompt",
  "row.copy": "复制文字",
  "row.copied": "已复制",
  "row.copyFailed": "无法复制。请展开这一行，选中文字后手动复制。",
  "row.empty": "没有识别到语音，未插入也未发送",
  "row.failed": "语音 prompt 处理失败",
  "row.raw": "逐字转写",

  "settings.title": "设置",
  "settings.model.section": "模型",
  "settings.model.baseUrl": "Base URL",
  "settings.model.baseUrlHint": "OpenAI 兼容的接口地址，会自动拼上 /chat/completions",
  "settings.model.model": "模型",
  "settings.model.modelHint": "需要支持音频输入",
  "settings.auth.section": "认证",
  "settings.auth.mode": "API key 来源",
  "settings.auth.none": "不需要",
  "settings.auth.key": "API key",
  "settings.auth.command": "Key helper 命令",
  "settings.auth.apiKey": "API key",
  "settings.auth.apiKeyHint": "以明文存在 daemon 主机上，所有已连接的客户端都能读到",
  "settings.auth.command.label": "命令",
  "settings.auth.command.hint": "在 daemon 主机的 shell 中执行，标准输出即为 key",
  "settings.auth.ttl": "Key 缓存时长（秒）",
  "settings.auth.ttlHint": "填 0 则每次录音都重新执行命令",
  "settings.auth.headers": "额外请求头",
  "settings.auth.headersHint": "每行一个，格式为 Name: value",
  "settings.context.section": "上下文",
  "settings.context.turns": "最近对话轮数",
  "settings.context.turnsHint": "附带之前的消息，帮助模型拼对专有名词",
  "settings.context.maxChars": "上下文长度上限（字符）",
  "settings.behavior.section": "行为",
  "settings.behavior.prompt": "额外的 prompt 指令",
  "settings.behavior.language": "插件语言",
  "settings.behavior.languageSystem": "跟随 Paseo",
  "settings.saved": "已保存",
  "settings.test": "测试连接",
  "settings.testing": "测试中…",
  "settings.invalidNumber": "请输入整数",
  "settings.invalidHeaders": "每行格式须为 Name: value",
  "settings.loadFailed": "无法加载设置：{error}",
} satisfies Record<MessageKey, string>;

export type Locale = "en" | "zh-CN";

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, "zh-CN": zhCN };

/** Maps a BCP 47 tag such as "zh-Hans-CN" or "en-US" to a supported locale. */
export function resolveLocale(tag: string | null | undefined): Locale {
  const lower = (tag ?? "").toLowerCase();
  if (lower === "zh" || lower.startsWith("zh-hans") || lower === "zh-cn" || lower === "zh-sg") {
    return "zh-CN";
  }
  return "en";
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params: Record<string, string | number> = {},
): string {
  const template = catalogs[locale][key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
