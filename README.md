# Tidy Voice Prompt

[English](README.md) | [简体中文](README.zh-CN.md)

A [Paseo](https://paseo.sh) plugin for speaking prompts instead of typing
them. Tap the microphone in a composer's toolbar (or **Rec** above an agent's
composer) and speak. When you are done, choose **Transcribe into input** (✓)
or **Transcribe and send** (↑), or discard (✕). The daemon sends the recording
to an audio-capable model, which transcribes it and tidies it up, removing
filler words, false starts, and repetition while keeping technical terms. The
tidied text lands in the composer, after anything already typed, or goes
straight to the agent.

## Why not Paseo's built-in dictation

- **It tidies, not just transcribes.** What reaches the agent reads like a
  typed prompt rather than a verbatim transcript.
- **It knows the conversation.** Recent turns go along as context, so project
  names, file paths, and identifiers come out spelled right.
- **Mixed-language speech works,** such as Chinese with English technical
  terms.
- **Any OpenAI-compatible audio model,** including internal gateways that
  authenticate with a key helper command.
- **Works in every composer:** a running agent, a new agent draft, and the
  New workspace screen.
- **You choose when you stop.** Put the text in the input box to edit it, or
  send it at once, like Paseo's own dictation.
- **A discard is not lost.** A discarded recording is still transcribed and
  kept in the agent's chat, with its verbatim transcript, to copy back.

It works with mixed-language speech, such as Chinese with English technical
terms. The plugin UI is available in English and Simplified Chinese and
follows Paseo's language setting.

![Recording in an agent's composer: the toolbar microphone has become a capsule with discard, a level meter and timer, insert, and send](assets/screenshots/recording.png)

![The tidied text in the composer, ready to edit or send](assets/screenshots/inserted.png)

![A discarded voice prompt, expanded, with the tidied text above the verbatim transcript](assets/screenshots/discarded.png)

<p>
  <img src="assets/screenshots/phone.png" alt="On a phone, the Rec pill's menu offers the same three choices" width="280">
</p>

## How it works

- **Two controls, one recorder.** Every composer gets a microphone in its
  toolbar, labelled *Speak a prompt (transcribe and tidy)* to set it apart
  from Paseo's own dictation. Paseo places it inline when there is room and in
  the composer's overflow (Agent settings) sheet when there is not, which is
  always the case on a phone. On a phone, running agents also show a **Rec**
  pill above the composer, the one control that is always on screen there.
  Both drive the same recording; the pill shows it only on the agent it is
  for. On wide layouts the toolbar microphone does everything, so the pill
  hides.
- **Finishing.** While recording, the toolbar microphone turns into a capsule
  in the theme's accent color: ✕ discard, the level meter and timer, ✓
  transcribe into input, and ↑ transcribe and send. ✓ and ↑ are the same
  solid disc, with ↑ last; ✕ is a faint disc. In the phone sheet it is a card
  with full-width accent rows. The pill opens a menu with the same three
  choices; opening it does not stop the recording. Until the text lands, the
  control shows a spinner and where the text is going.
- **Send needs an agent.** Draft and New workspace composers have no agent
  yet, so they offer only ✓. In an agent composer, the toolbar offers ↑ when
  the plugin could match the composer to its agent (see Limits); a phone's
  pill always can.
- **Recording** happens on the client. On iOS and Android the plugin uses the
  Paseo app's own native audio recorder; on desktop and web it uses the
  browser `MediaRecorder`.
- **Transcribe into input** appends the tidied text to the composer it was
  recorded for: as is when the composer is empty, otherwise after a space (or
  directly after a trailing newline). The cursor moves to the end of the
  input. Text already in the composer goes along as context, so the model can
  continue it, but it is never rewritten.
- **Transcribe and send** sends one message: the text already in the
  composer followed by the spoken continuation, tidied together (the typed
  part keeps its wording). Once the daemon has sent it, the composer is
  cleared, unless you kept typing meanwhile. Attachments in the composer are
  not visible to plugins and are not sent; send those with Paseo's own Send
  button.
- **Context.** For a running agent, a few recent turns go along too, so names
  come out spelled right.
- **Discard keeps the words.** ✕ still transcribes the recording in the
  background. In a running agent's chat a collapsed *Discarded voice prompt*
  line then appears with a one-line preview and a copy button; click it to see
  the full tidied text, selectable, and the verbatim transcript. A mis-tap
  costs nothing. Failure rows stay expanded so errors are visible. In a draft
  or New workspace composer the text goes to **Insert last voice prompt**
  instead; it is never inserted on its own.
- **No other rows.** Inserted text is in the composer and sent text is in the
  chat, so neither adds a row; only failures do, so an error stays visible
  after a phone's sheet closes. Rows from earlier versions still render.
- **If the text cannot be inserted**, for example because the composer closed
  or the New workspace screen is creating the workspace, the plugin keeps it
  and shows an error. **Insert last voice prompt** appears in the composer
  toolbar (and in the pill's menu) to put it in any composer.
- Clips shorter than 0.6 s, and clips with no recognizable speech, are
  dropped.
- **Before recording**, the plugin checks that the endpoint, credential, and
  model work by listing models (no tokens spent). A passing check is reused for
  10 minutes; a failing one is retried after 30 seconds, on each tap, and after
  settings are saved. If they do not, the controls show a warning icon and
  refuse to record, explaining why.

## Setup

Open **Settings → Plugins → Tidy Voice Prompt → Settings**.

![The plugin's settings: endpoint, model, key helper command, and context limits](assets/screenshots/settings.png)

| Setting | Default | Notes |
| --- | --- | --- |
| Base URL | Gemini's OpenAI-compatible endpoint | Any OpenAI-compatible `/chat/completions` endpoint that accepts `input_audio`. |
| Model | `gemini-3.5-flash` | Must accept audio input. |
| API key source | API key | `API key`, `Key helper command`, or `None`. |
| API key | empty | Stored in plain text in the daemon's plugin settings and readable by every connected client. |
| Key helper command | empty | Runs in a shell on the daemon host; the last line of its standard output is used as the key. |
| Cache key for | 1800 s | How long a helper's key is reused. `0` reruns it for every recording. |
| Extra headers | none | One `Name: value` per line, sent with every request. |
| Recent turns | 3 | Earlier messages sent as context so the model spells names right. |
| Context size limit | 8000 characters | Oldest context is dropped first. |
| Extra prompt instructions | empty | Appended to the built-in prompt. |
| Plugin language | follow Paseo | English or Simplified Chinese. |

Changes save automatically. Use **Test connection** to check the URL, key, and model with a text-only request.

Settings live in `$PASEO_HOME/plugin-settings/tidy-voice-prompt/preferences.json` on
the daemon host (`~/.paseo` by default) and can also be edited there. For
example, to use an internal gateway with a credential helper:

```json
{
  "version": 1,
  "values": {
    "baseUrl": "https://gateway.example.com/v1",
    "model": "gemini-3.5-flash",
    "authMode": "command",
    "apiKeyCommand": "my-gateway-key-helper",
    "extraHeaders": { "X-Client-Name": "paseo-tidy-voice-prompt" }
  }
}
```

Omitted values take their defaults.

Paseo rewrites this file as a single line on every save. Keys follow a fixed
order (the schema's, with extra headers sorted by name), so for version control
pipe it through `jq --sort-keys .` or `jq .` to get a stable, indented copy;
the plugin reads either form.

## Install

```bash
paseo plugin add github:YoungCatChen/paseo-tidy-voice-prompt
```

Requires Paseo 0.16.0 or later (composer toolbar items). The plugin has no
runtime dependencies to install.

## Limits

- One recording at a time across all composers on a client.
- No keyboard shortcuts: Paseo gives plugins no way to register them.
- Settings from earlier versions, *Review before sending* and *Send
  immediately*, are ignored; choose insert or send when you stop.
- The microphone cannot sit next to Paseo's built-in dictation button; Paseo
  decides where plugin controls go.
- A composer item is not told which agent it belongs to. The plugin matches
  it to the focused agent when it can; when it cannot, the text still goes to
  that composer, but without conversation context, and the toolbar offers no
  send.
- The pill hides whenever a composer item is mounted in a wide layout. Paseo
  does not tell an item whether it sits in the toolbar or in the overflow
  sheet, so a crowded wide toolbar that moves the microphone into the sheet
  hides the pill too; open the sheet to record.
- The toolbar control always sits after Paseo's own left-hand controls.
  Paseo gives plugins no placement option, so it cannot move to the right edge
  next to Send.
- On a phone the toolbar microphone lives in the controls sheet. If the
  sheet's composer is gone when the text arrives, it is kept for **Insert last
  voice prompt**; the pill shows the failure on running agents.
- The tidied text is held only in client memory until inserted. Results not
  yet collected are lost if the daemon restarts.
- Reaching the native recorder relies on Paseo shipping `expo-audio` and
  `expo-file-system` native modules. A Paseo release that removes or renames
  them would break mobile recording without breaking desktop.
- The audio and recent conversation are sent to the configured endpoint.
- The timeline row appears above the turn's "Worked for" footer. Paseo pins
  that footer to the agent's last reply, and plugins cannot reorder rows.
- Following Paseo's language reads Paseo's own stored app settings, which are
  not a public plugin API. If that ever stops working, the plugin falls back to
  the device language.

## Development

```bash
npm install
npm run check   # typecheck, then parse the client bundle with Hermes
paseo plugin install "$PWD" --id tidy-voice-prompt-dev
paseo plugin reload tidy-voice-prompt-dev
paseo plugin logs tidy-voice-prompt-dev
```

The Paseo mobile app runs plugin client bundles on Hermes, which rejects some
syntax that typecheck and esbuild accept, notably `class`. Client code
therefore uses closures and tagged errors; `npm run check` catches regressions.
