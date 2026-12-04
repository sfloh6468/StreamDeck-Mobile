import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const dir = 'generated-artifacts/intercom-voice';
const conversation = `${dir}/conversation-measured-timing.mp4`;
const room = 'generated-artifacts/wifi-demo/hotel-distant-hallway-source.mp3';
const restaurant = `${dir}/restaurant-ambience-source.mp3`;
const output = `${dir}/conversation-approved-hotel-ambience.mp4`;
for (const file of [conversation, room, restaurant]) {
  if (!existsSync(file)) throw new Error(`Missing source: ${file}`);
}

// Keep the accepted dialogue entirely at its original timing and gain.
// Only the two added environment tracks receive fades or level changes.
const filters = [
  '[0:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=12.875,asetpts=N/SR/TB[dialogue]',
  '[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=6.666667,asetpts=PTS-STARTPTS,' +
    'acompressor=threshold=0.125:ratio=4:attack=10:release=250,' +
    'alimiter=limit=0.125:level=false:latency=true,volume=-16dB,' +
    'afade=t=in:st=1:d=0.4,afade=t=out:st=6.416667:d=0.25,asetpts=N/SR/TB[room]',
  '[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=6.208333,asetpts=PTS-STARTPTS,volume=-12.5dB,' +
    'afade=t=in:st=0:d=0.2,afade=t=out:st=5.858333:d=0.35,' +
    'adelay=6667:all=1,asetpts=N/SR/TB[restaurant]',
  '[dialogue][room][restaurant]amix=inputs=3:duration=first:normalize=0,apad,atrim=duration=12.875,asetpts=N/SR/TB,afade=t=in:st=1:d=0.15[a]',
];
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error',
  '-i', conversation, '-i', room, '-i', restaurant,
  '-filter_complex', filters.join(';'),
  '-map', '0:v:0', '-map', '[a]',
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
  '-t', '12.875', '-movflags', '+faststart', output,
], { stdio: 'inherit' });
console.log(output);
