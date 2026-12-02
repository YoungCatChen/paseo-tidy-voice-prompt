Speak your prompts instead of typing them. Tap the microphone in any composer's toolbar, or **Rec** above an agent's composer, and speak. When you are done, choose **Transcribe into input**, **Transcribe and send**, or discard. An audio-capable model of your choice transcribes the recording and tidies it, removing filler words, false starts, and repetition while keeping technical terms intact. The result goes into the composer, after anything you already typed, or straight to the agent.

It works in a running agent's composer, a new agent draft, and the New workspace screen. Unlike plain dictation, it uses the recent conversation as context, so project names, file paths, and identifiers come out spelled right. Mixed-language speech works, for example Chinese with English technical terms. The plugin UI is available in English and Simplified Chinese and follows Paseo's language setting.

## How it works

Recording runs on the client: the Paseo app's native recorder on iOS and Android, and the browser recorder on desktop and web. The toolbar microphone, and on phones the agent's **Rec** pill, drive one shared recorder; on wide layouts the pill hides, since the toolbar control does everything. While recording, the toolbar shows an accent-colored capsule with discard, a live level meter and timer, insert, and send; a phone's controls sheet shows the same choices as a card, and the pill as a menu. Paseo places the microphone inline in the toolbar when there is room, and in the composer's controls sheet otherwise, which is always the case on a phone.

The clip is uploaded to the daemon, which calls the model. The client then appends the tidied text to the composer it was recorded for and moves the cursor to the end. Text already in the composer is sent along as context but never rewritten. For a running agent, a row in its chat keeps the verbatim transcript beside the text that was put in the composer.

**Transcribe and send** sends the text already in the composer and the spoken continuation as one tidied message, then clears the composer unless you kept typing. It needs a running agent, so draft and New workspace composers only insert; composer attachments are not sent. If text cannot be inserted, for example because its composer closed, it is kept and **Insert last voice prompt** appears in the composer toolbar and the pill's menu. Discard still transcribes in the background: a running agent's chat gets a collapsed *Discarded voice prompt* line with a preview and a copy button that expands to the selectable text, and drafts keep the text for **Insert last voice prompt**. Inserted and sent text add no chat row; only discards and failures do. Clips under 0.6 seconds, and clips with no recognizable speech, are dropped.

## Setup

Open the plugin's settings and choose:

- An OpenAI-compatible base URL. The default is Gemini's OpenAI-compatible endpoint.
- A model that accepts `input_audio` in chat completions. The default is `gemini-3.5-flash`. OpenAI's own chat models do not accept the M4A audio the mobile app records.
- A credential: an API key, a helper command run on the daemon host whose last output line is the key, or none.

Optional settings cover extra request headers, how many recent turns and characters of context to send, extra prompt instructions, and the plugin language. Changes save automatically. **Test connection** checks the setup with a short text request.

Before recording, the plugin lists the endpoint's models (no tokens are spent) to confirm the URL, credential, and model work. If they do not, the controls show a warning icon and refuses to record, explaining why. A passing check is reused for 10 minutes; a failing one is retried on the next tap, after 30 seconds, and whenever settings change.

Requires Paseo 0.16.0 or later.

## Data and access

- Each recording, the text already in its composer, and, for a running agent, up to the configured number of recent user and assistant messages, are sent to the endpoint you configure, along with any extra headers.
- Settings, including an API key if you enter one, are stored as plain text in the daemon's plugin settings, readable by every client connected to that daemon. A helper command avoids storing the key; it runs with the daemon user's permissions.
- On iOS and Android the plugin calls the Paseo app's built-in Expo audio, file system, and localization native modules directly, and reads Paseo's stored app settings to follow its language. These are not public plugin APIs; if a Paseo release changes them, mobile recording or language detection may stop working while desktop recording keeps working.
- On mobile, the recording file is deleted from the app cache once read for upload; on desktop and web it stays in memory. The daemon holds audio in memory only while the request runs and never writes it to disk. For running agents, the verbatim transcript and the tidied text are kept in the agent's chat history, like any other message.

## Limits

- One recording at a time per client. No keyboard shortcuts; plugins cannot register them.
- Paseo decides where plugin controls go; the microphone cannot sit beside the built-in dictation button.
- A toolbar item is not told which agent it belongs to. The plugin matches it to the focused agent when it can; otherwise the text still goes to that composer, without conversation context or a send option.
- The pill hides whenever a wide layout mounts the toolbar item, including when a crowded toolbar has moved it into the overflow sheet; Paseo does not tell plugins which. Plugin controls also cannot be placed beside Send.
- Tidied text waiting to be inserted lives in client memory only, and results not yet collected are lost if the daemon restarts.
- A discard or failure row appears above the turn's "Worked for" footer; plugins cannot reorder rows.
