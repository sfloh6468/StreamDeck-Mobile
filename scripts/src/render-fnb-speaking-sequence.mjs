import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

const directory = "generated-artifacts/intercom-voice";
const husbandVideo = "attached_assets/Husband_speaking_into_smartphone_d89624c0_1796363124393.mp4";
const husbandVoice = "attached_assets/ElevenLabs_2026-12-03T14_48_54_Deep_Bass_-_Malaysian_Soul,_Bil_1796309385256.mp3";
const staffReply = `${directory}/fnb-reply-elevenlabs-voice.mp4`;
const husbandOutput = `${directory}/husband-speaking-voice-delayed.mp4`;
const sequenceOutput = `${directory}/husband-orders-fnb-replies-delayed.mp4`;

for (const file of [husbandVideo, husbandVoice, staffReply]) {
  if (!existsSync(file)) throw new Error(`Missing input: ${file}`);
}
mkdirSync(directory, { recursive: true });

function render(args) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

// User requested the husband's voice 1.5 seconds later than the prior edit.
// Keep the prior pacing and staff reply unchanged.
render([
  "-i", husbandVideo, "-i", husbandVoice,
  "-filter_complex", "[1:a]atempo=1.15,adelay=2700:all=1,apad[a]",
  "-map", "0:v:0", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
  "-t", "7.93", "-movflags", "+faststart", husbandOutput,
]);

// Keep the full husband shot so the delayed sentence finishes before the cut.
render([
  "-i", husbandOutput, "-i", staffReply,
  "-filter_complex", [
    "[0:v]trim=duration=7.93,setpts=PTS-STARTPTS,setsar=1[v0]",
    "[0:a]atrim=duration=7.93,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a0]",
    "[1:v]trim=duration=6.2,setpts=PTS-STARTPTS,setsar=1[v1]",
    "[1:a]atrim=duration=6.2,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a1]",
    "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
  ].join(";"),
  "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-crf", "18", "-preset", "fast",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
  sequenceOutput,
]);
console.log(JSON.stringify({ husbandOutput, sequenceOutput }));
