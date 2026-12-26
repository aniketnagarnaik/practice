import { readFileSync } from "node:fs";
import { readFile as readFileAsync } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatTranscript, normalizeTranscript, splitForSend } from "./transcript.mjs";

const DEFAULT_AGENT_ID = "bc-2b252675-7032-4478-8b6e-664d2820a3d5";
const API_BASE = "https://api.cursor.com/v1/agents";
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const KEY_FILE = ".cursor-api-key";

function isProjectRoot(dir) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
    return pkg?.name === "interview-whiteboard";
  } catch {
    return false;
  }
}

export function projectRoot() {
  const fromEnv = process.env.WHITEBOARD_PROJECT_ROOT?.trim() ?? "";
  if (fromEnv !== "") return path.resolve(fromEnv);

  // Resolve from the running process, never from the module URL. Next/Turbopack
  // rewrites import.meta.url when it bundles this file, and that value can point
  // at the machine that compiled the route.
  const cwd = process.cwd();
  if (isProjectRoot(cwd)) return cwd;

  let dir = cwd;
  for (let i = 0; i < 8; i += 1) {
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
    if (isProjectRoot(dir)) return dir;
  }
  return cwd;
}

export function keyPath() {
  return path.join(projectRoot(), KEY_FILE);
}

export function dataDir() {
  const override = process.env.WHITEBOARD_DATA_DIR?.trim() ?? "";
  if (override === "") return path.join(projectRoot(), "whiteboard-data");
  return path.isAbsolute(override) ? override : path.resolve(projectRoot(), override);
}

export function agentId() {
  const value = process.env.CURSOR_AGENT_ID?.trim() ?? "";
  return value !== "" ? value : DEFAULT_AGENT_ID;
}

async function readRequired(name) {
  const file = path.join(dataDir(), name);
  try {
    return await readFileAsync(file);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error(`Missing ${name} in ${dataDir()}. Draw and save the board first.`);
    }
    throw error;
  }
}

export async function readApiKey() {
  const fromEnv = process.env.CURSOR_API_KEY?.trim() ?? "";
  if (fromEnv !== "") return fromEnv;
  try {
    const value = (await readFileAsync(keyPath(), "utf8")).trim();
    if (value !== "") return value;
  } catch (error) {
    if (!error || error.code !== "ENOENT") throw error;
  }
  throw new Error(`Set CURSOR_API_KEY or create ${keyPath()} with the key.`);
}

function summarizeDiagram(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "diagram.json could not be parsed.";
  }
  const elements = Array.isArray(parsed?.elements) ? parsed.elements : [];
  const labels = [];
  const counts = {};
  for (const element of elements) {
    const type = typeof element?.type === "string" ? element.type : "unknown";
    counts[type] = (counts[type] ?? 0) + 1;
    if (typeof element?.text === "string" && element.text.trim() !== "") {
      labels.push(element.text.trim());
    }
  }
  const countText = Object.entries(counts)
    .map(([type, count]) => `${count} ${type}`)
    .join(", ");
  const labelText = labels.length > 0 ? labels.join("; ") : "(no text labels)";
  return `Elements: ${countText || "none"}. Labels: ${labelText}.`;
}

export async function buildRequest() {
  const notes = (await readRequired("notes.txt")).toString("utf8");
  const diagramJson = (await readRequired("diagram.json")).toString("utf8");
  const png = await readRequired("diagram.png");
  if (png.length === 0) throw new Error("diagram.png is empty.");
  if (png.length > MAX_IMAGE_BYTES) throw new Error("diagram.png is larger than 15 MB.");
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error("diagram.png is not a PNG image.");
  }
  const text = [
    "[Whiteboard update]",
    "",
    "Notes:",
    notes.trim() === "" ? "(empty)" : notes.trimEnd(),
    "",
    "Diagram summary:",
    summarizeDiagram(diagramJson),
  ].join("\n");
  return {
    url: `${API_BASE}/${encodeURIComponent(agentId())}/runs`,
    body: {
      prompt: {
        text,
        images: [
          {
            data: png.toString("base64"),
            mimeType: "image/png",
          },
        ],
      },
    },
  };
}

export async function buildTranscriptRequests() {
  let entries;
  try {
    entries = normalizeTranscript(JSON.parse(await readFileAsync(path.join(dataDir(), "transcript.json"), "utf8")));
  } catch (error) {
    if (error && error.code === "ENOENT") throw new Error("The transcript is empty.");
    if (error instanceof SyntaxError) throw new Error("transcript.json could not be parsed.");
    throw error;
  }
  if (!entries) throw new Error("transcript.json is not a valid transcript.");
  if (entries.length === 0) throw new Error("The transcript is empty.");

  const first = new Date(entries[0].at);
  const last = new Date(entries[entries.length - 1].at);
  const fromMic = entries.filter((entry) => entry.source === "mic").length;
  const parts = splitForSend(formatTranscript(entries));
  const url = `${API_BASE}/${encodeURIComponent(agentId())}/runs`;
  return parts.map((part, index) => {
    const heading =
      parts.length === 1 ? "[Interview transcript]" : `[Interview transcript, part ${index + 1} of ${parts.length}]`;
    const header =
      index === 0
        ? [
            heading,
            "",
            `Session: ${first.toLocaleString()} to ${last.toLocaleTimeString()}`,
            `Lines: ${entries.length} (${fromMic} from live speech recognition, which can mishear words; ${entries.length - fromMic} pasted in).`,
            "Please give post-session feedback once all parts have arrived.",
            "",
          ]
        : [heading, ""];
    return { url, body: { prompt: { text: [...header, part].join("\n") } } };
  });
}

function authHeader(apiKey) {
  return `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
}

async function postRun(url, apiKey, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      authorization: authHeader(apiKey),
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text === "" ? null : JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

function isBusy(result) {
  if (result.status !== 409) return false;
  const code = result.json?.error?.code ?? result.json?.code ?? result.json?.error;
  return code === "agent_busy" || result.text.includes("agent_busy");
}

async function deliver(request, apiKey, { steer = false } = {}) {
  let result = steer
    ? await postRun(request.url, apiKey, { prompt: request.body.prompt, delivery: "steer" })
    : await postRun(request.url, apiKey, request.body);
  if (!steer && isBusy(result)) {
    result = await postRun(request.url, apiKey, {
      prompt: request.body.prompt,
      delivery: "steer",
    });
  }
  if (result.status < 200 || result.status >= 300) {
    const detail = result.json?.error?.message ?? result.json?.message ?? result.text.slice(0, 300);
    throw new Error(`Send failed (${result.status}): ${detail}`);
  }
  return result;
}

export async function sendWhiteboard({ dryRun = false } = {}) {
  const request = await buildRequest();
  if (dryRun) {
    return {
      dryRun: true,
      url: request.url,
      body: request.body,
      imageBytes: Buffer.from(request.body.prompt.images[0].data, "base64").length,
    };
  }
  const apiKey = await readApiKey();
  const result = await deliver(request, apiKey);
  return { dryRun: false, status: result.status, response: result.json };
}

export async function sendTranscript({ dryRun = false } = {}) {
  const requests = await buildTranscriptRequests();
  if (dryRun) return { dryRun: true, parts: requests.length, requests };
  const apiKey = await readApiKey();
  let last;
  for (let i = 0; i < requests.length; i += 1) {
    // Part 1 starts (or steers) a run; later parts steer into it so they arrive together.
    last = await deliver(requests[i], apiKey, { steer: i > 0 });
  }
  return { dryRun: false, status: last.status, parts: requests.length, response: last.json };
}

function printDryRun(result) {
  const image = result.body.prompt.images[0];
  console.log(
    JSON.stringify(
      {
        dryRun: true,
        method: "POST",
        url: result.url,
        imageBytes: result.imageBytes,
        imageBase64Chars: image.data.length,
        imagePrefix: image.data.slice(0, 16),
        body: result.body,
      },
      null,
      2,
    ),
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const dryRun = process.argv.includes("--dry-run");
  const transcript = process.argv.includes("--transcript");
  try {
    const result = transcript ? await sendTranscript({ dryRun }) : await sendWhiteboard({ dryRun });
    if (result.dryRun && transcript) {
      console.log(
        JSON.stringify(
          {
            dryRun: true,
            method: "POST",
            parts: result.parts,
            partChars: result.requests.map((request) => request.body.prompt.text.length),
            requests: result.requests,
          },
          null,
          2,
        ),
      );
    } else if (result.dryRun) printDryRun(result);
    else console.log(JSON.stringify({ ok: true, status: result.status, parts: result.parts ?? 1, response: result.response }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
