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
