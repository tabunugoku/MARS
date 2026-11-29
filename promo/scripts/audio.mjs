// Generates the promo's background music and picture-synced sound effects with
// the ElevenLabs API. The key is read from ELEVENLABS_API_KEY and never printed.
// Output goes to public/audio/ (gitignored). Existing files are kept; pass
// --force to replace them, or name files to make only those
// (`node scripts/audio.mjs --force bgm.mp3`).
import { mkdir, writeFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const key = process.env.ELEVENLABS_API_KEY;
if (!key) {
  console.error("ELEVENLABS_API_KEY is not set.");
  process.exit(1);
}
const args = process.argv.slice(2);
const force = args.includes("--force");
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "audio");
await mkdir(outDir, { recursive: true });

const API = "https://api.elevenlabs.io/v1";

// The video is 56 s (1680 frames at 30 fps); the music is 60 s so the
// composition can shape the opening bloom and final fade-out cleanly.
const music = {
  file: "bgm.mp3",
  url: `${API}/music`,
  body: {
    prompt:
      "Refined, cinematic modern product-launch instrumental for a self-hosted manga reading server called MARS. " +
      "Warm analog synth pads, intimate felt piano, delicate plucks, and a crisp minimalist electronic pulse around 104 BPM. " +
      "0 to 6 seconds: spacious deep cosmic synth bloom with warm low resonance. " +
      "6 to 22 seconds: a clean tactile groove and soft felt piano motif enter with poised momentum. " +
      "22 to 44 seconds: layered shimmering arpeggios and warm bass add richness and forward energy without clutter. " +
      "44 to 60 seconds: uplifting warm emotional swell peaking around 49 seconds, then resolving into a spacious glowing held chord that fades softly. " +
      "High-craft, warm, futuristic yet cozy night-time atmosphere. Strictly instrumental, no vocals.",
    music_length_ms: 60000,
    force_instrumental: true,
  },
};

const effects = [
  [
    "ignite.mp3",
    "Deep warm analog synth sub-bass swell rising gently into a delicate crystalline shimmer as stars form a planet, refined and spacious, no harsh distortion",
    2.2,
  ],
  [
    "whoosh.mp3",
    "Silky low-mid airy motion swoosh for a sleek dark interface window gliding smoothly into frame, soft attack, clean decay, subtle and modern",
    0.9,
  ],
  [
    "scan-tick.mp3",
    "Single crisp muted tactile studio detent tick with tiny warm resonance, subtle UI scan feedback, very short and clean, dry",
    0.5,
  ],
  [
    "lock-click.mp3",
    "Refined soft precision mechanical latch click confirming a locked setting, warm damped tone, intimate and clean, dry",
    0.6,
  ],
  [
    "page-turn.mp3",
    "A single crisp authentic paper manga page turning cleanly by hand, close studio microphone, tactile and clear, zero background noise",
    0.9,
  ],
  [
    "tap.mp3",
    "A soft precise modern trackpad tap click, subtle and muted, very short, clean silence after",
    0.5,
  ],
  [
    "morph.mp3",
    "Smooth delicate layered paper-and-air glide for interface cards rearranging fluidly in space, soft tactile swoosh",
    0.85,
  ],
  [
    "sync-ping.mp3",
    "Warm subtle two-note muted marimba and glass harmonic confirmation chime, soft attack, clean gentle decay",
    1.1,
  ],
  [
    "typing.mp3",
    "Clean rhythmic low-profile laptop keyboard typing at a brisk even pace, warm muted keycaps, intimate dry studio recording",
    3.2,
  ],
  [
    "chime.mp3",
    "Lush warm cinematic resolving harmonic chord bell pad, soft organic attack, long glowing decay for a brand logo reveal at the end of a launch film",
    2.8,
  ],
].map(([file, text, seconds]) => ({
  file,
  url: `${API}/sound-generation`,
  body: { text, duration_seconds: seconds, prompt_influence: 0.65 },
}));

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

const jobs = [music, ...effects];
const knownFiles = new Set(jobs.map((j) => j.file));
const only = [];
for (const a of args) {
  if (a === "--force") continue;
  if (a.startsWith("-")) {
    console.error(`Unknown option: ${a}`);
    process.exit(1);
  }
  if (!knownFiles.has(a)) {
    console.error(`Unknown audio file: ${a}. Expected one of: ${[...knownFiles].join(", ")}`);
    process.exit(1);
  }
  only.push(a);
}

for (const job of jobs) {
  if (only.length && !only.includes(job.file)) continue;
  const dest = path.join(outDir, job.file);
  if (!force && (await exists(dest))) {
    console.log(`skip ${job.file} (exists)`);
    continue;
  }
  let res;
  try {
    res = await fetch(job.url, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify(job.body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err) {
    console.error(`failed ${job.file}: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
    continue;
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    console.error(`failed ${job.file}: HTTP ${res.status} ${detail}`);
    process.exitCode = 1;
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
  console.log(`wrote ${job.file} (${Math.round(buf.length / 1024)} KB)`);
}
