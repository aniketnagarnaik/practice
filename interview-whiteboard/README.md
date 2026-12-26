# Interview whiteboard

A drawing board, notes, and a 45-minute timer.

## Run locally

1. Install Node.js from https://nodejs.org
2. In this folder, run `npm install`
3. Run `npm run dev`
4. Open http://localhost:3000

Local mode needs no database and no sign-in. Leave `DATABASE_URL` unset.

Every auto-save writes these files:

- `whiteboard-data/notes.txt`
- `whiteboard-data/diagram.png`
- `whiteboard-data/diagram.json`
- `whiteboard-data/timer.json`

The default folder is `./whiteboard-data`. Set `WHITEBOARD_DATA_DIR` to use a different folder.

The same saved state is available at:

- http://localhost:3000/latest/notes.txt
- http://localhost:3000/latest/diagram.png
- http://localhost:3000/latest/diagram.json

## Send the board to the interviewer

1. Create an API key on the Cursor dashboard.
2. Set `CURSOR_API_KEY` to that key, or put the key in a local `.cursor-api-key` file. Do not commit the key.
3. Run the app with `npm run dev`.
4. Click **Send to interviewer**, or run `npm run send`.

The default agent id is `bc-2b252675-7032-4478-8b6e-664d2820a3d5`. Set `CURSOR_AGENT_ID` to send to a different agent.

To print the request without sending it:

```bash
npm run send:dry-run
```

## Session transcript

The **Transcript** panel under the notes records the session with a time and a speaker on every line. It saves with the board to `whiteboard-data/transcript.json`. The text is also at http://localhost:3000/latest/transcript.txt.

What it captures:

- **Candidate (automatic):** press **Start mic** in Google Chrome and allow the microphone. Chrome's built-in speech recognition turns your speech into lines until you press **Stop**. Chrome sends the audio to Google's speech service, so you need a network connection.
- **Interviewer (manual):** the interviewer speaks in Cursor's voice call, in another app. Chrome on a Mac cannot record another app's audio, and its speech recognition only hears the microphone. Copy the interviewer's lines from the Cursor chat and paste them under **Add interviewer lines**. Lines can start with a time, such as `[14:03:10] Interviewer: ...` or `2:05 PM Candidate: ...`. Lines without a speaker label count as Interviewer. Lines without a time are stamped when you add them.

Wear headphones. On speakers, the microphone also picks up the interviewer and labels those words as Candidate. If that happens, set **Mic is** to Interviewer while the interviewer speaks, or delete the line with its × button.

**Copy** puts the whole transcript on the clipboard. **Send transcript** sends it to the same agent as **Send to interviewer**, with the same API key. Each message is at most 50,000 characters. A longer transcript goes out as numbered parts.

From the terminal:

```bash
npm run send:transcript
npm run send:transcript:dry-run
```
