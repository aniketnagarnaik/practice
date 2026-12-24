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
