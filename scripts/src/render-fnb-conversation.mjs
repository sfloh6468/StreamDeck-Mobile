import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const inputs = {
  staff: "attached_assets/Staff_taking_order_at_touchscreen_dfaf1f17_1796359686338.mp4",
  phone: "attached_assets/09-phone-streamdeck-login_1796360256748.png",
  guestVoice: "attached_assets/ElevenLabs_2026-12-03T14_48_54_Deep_Bass_-_Malaysian_Soul,_Bil_1796309385256.mp3",
  staffVoice: "attached_assets/ElevenLabs_2026-12-04T04_51_27_Roy_pvc_s50_sim75_v4_1796359923140.mp3",
};
const output = "generated-artifacts/intercom-voice/fnb-conversation-cutaway.mp4";
const firstDuration = 6.75;
const secondDuration = 5.75;

for (const file of Object.values(inputs)) {
  if (!existsSync(file)) throw new Error(`Missing input: ${file}`);
}
mkdirSync(path.dirname(output), { recursive: true });

// Keep both voices at their original speed. Use cutaways rather than claiming
// to synchronize mouth movements. The phone remains an uncomposited placeholder.
const filters = [
  `[0:v]trim=duration=${firstDuration},setpts=PTS-STARTPTS,fps=24,setsar=1,format=yuv420p[v0]`,
  `[1:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24,trim=duration=${secondDuration},setpts=PTS-STARTPTS,format=yuv420p[v1]`,
  `[2:a]loudnorm=I=-18:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,adelay=350:all=1,apad,atrim=duration=${firstDuration},asetpts=PTS-STARTPTS[a0]`,
  `[3:a]loudnorm=I=-18:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,adelay=350:all=1,apad,atrim=duration=${secondDuration},asetpts=PTS-STARTPTS[a1]`,
  "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
].join(";");

execFileSync("ffmpeg", [
  "-y", "-hide_banner", "-loglevel", "error",
  "-i", inputs.staff,
  "-loop", "1", "-framerate", "24", "-i", inputs.phone,
  "-i", inputs.guestVoice,
  "-i", inputs.staffVoice,
  "-filter_complex", filters,
  "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-preset", "fast", "-crf", "18",
  "-c:a", "aac", "-b:a", "192k",
  "-t", String(firstDuration + secondDuration),
  "-movflags", "+faststart", output,
], { stdio: "inherit" });
console.log(output);
