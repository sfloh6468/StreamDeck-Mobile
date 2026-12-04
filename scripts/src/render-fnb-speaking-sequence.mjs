import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

const directory = "generated-artifacts/intercom-voice";
const husbandVideo = "attached_assets/Husband_speaking_into_smartphone_d89624c0_1796363124393.mp4";
const husbandVoice = "attached_assets/ElevenLabs_2026-12-03T14_48_54_Deep_Bass_-_Malaysian_Soul,_Bil_1796309385256.mp3";
const staffReply = `${directory}/fnb-reply-elevenlabs-voice.mp4`;
const husbandOutput = `${directory}/husband-speaking-measured-timing.mp4`;
const sequenceOutput = `${directory}/conversation-measured-timing.mp4`;

for (const file of [husbandVideo, husbandVoice, staffReply]) {
  if (!existsSync(file)) throw new Error(`Missing input: ${file}`);
}
mkdirSync(directory, { recursive: true });

function render(args) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

// Match the source dialogue's measured phrase boundaries rather than stacking
// offsets: Hello at 1.202–1.578s, remainder at 1.863–6.231s.
// This is phrase-level audio alignment, not mouth-shape modification.
render([
  "-i", husbandVideo, "-i", husbandVoice,
  "-filter_complex", [
    "[1:a]asplit=2[hello][order]",
    "[hello]atrim=start=0:end=0.63,asetpts=PTS-STARTPTS,atempo=1.26536,asetpts=N/SR/TB,adelay=1202:all=1[h]",
    "[order]atrim=start=0.63,asetpts=PTS-STARTPTS,atempo=1.14163,asetpts=N/SR/TB,adelay=1724:all=1[o]",
    "[h][o]amix=inputs=2:normalize=0,apad,asetpts=N/SR/TB[a]",
  ].join(";"),
  "-map", "0:v:0", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
  "-t", "7.93", "-movflags", "+faststart", husbandOutput,
]);

// Retain a brief pause after the order, then cut to the approved staff reply.
render([
  "-i", husbandOutput, "-i", staffReply,
  "-filter_complex", [
    "[0:v]trim=duration=6.65,setpts=PTS-STARTPTS,setsar=1[v0]",
    "[0:a]atrim=duration=6.65,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a0]",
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
