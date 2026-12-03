"""Checks actual media, caption coverage and complete decoding of the final film."""
from pathlib import Path
import hashlib
import importlib.util
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs/hotel-presentation"
WORK = ROOT / "generated-artifacts/hotel-presentation"
module_spec = importlib.util.spec_from_file_location(
    "render", ROOT / "scripts/render-hotel-presentation.py")
render = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(render)

spec = json.loads((DOC / "scenes.json").read_text())
timings = json.loads((WORK / "timings.json").read_text())
assert len(spec["scenes"]) == len(timings) == 12
assert [s["id"] for s in spec["scenes"]] == [t["id"] for t in timings]
cue_count = 0
max_cps = 0
for scene, timing in zip(spec["scenes"], timings):
    assert " ".join(c["text"] for c in timing["cues"]) == scene["narration"]
    assert 0.88 <= timing["tempo"] <= 1.30
    assert timing["speechEnd"] <= 14.101
    last = 0
    for cue in timing["cues"]:
        assert 0 <= last <= cue["start"] < cue["end"] <= 15
        lines = render.textwrap.wrap(cue["text"], width=42)
        assert len(lines) <= 2 and all(len(line) <= 42 for line in lines)
        cps = len(cue["text"]) / (cue["end"] - cue["start"])
        # Generous accessibility ceiling for technical names and short acronyms.
        assert cps < 25, (scene["id"], cps, cue["text"])
        max_cps = max(max_cps, cps)
        last = cue["end"]
        cue_count += 1
srt = (DOC / "english-captions.srt").read_text()
assert len(re.findall(r" --> ", srt)) == cue_count
assert (DOC / "script-and-storyboard.md").read_text().count("**Narration**") == 12
film = DOC / "streamdeck-hotel-presentation-720p.mp4"
probe = json.loads(subprocess.check_output([
    "ffprobe", "-v", "error", "-show_format", "-show_streams",
    "-of", "json", str(film)], text=True))
video = next(s for s in probe["streams"] if s["codec_type"] == "video")
audio = next(s for s in probe["streams"] if s["codec_type"] == "audio")
subtitle = next(s for s in probe["streams"] if s["codec_type"] == "subtitle")
assert (video["width"], video["height"]) == (1280, 720)
assert video["codec_name"] == "h264" and video["pix_fmt"] == "yuv420p"
assert video["r_frame_rate"] == "25/1"
assert audio["codec_name"] == "aac" and audio["channels"] == 2
assert subtitle["tags"]["language"] == "eng"
assert abs(float(probe["format"]["duration"]) - 180) < .1
assert abs(float(audio["duration"]) - float(video["duration"])) < .1
data = film.read_bytes()
assert data.index(b"moov") < data.index(b"mdat"), "MP4 must support fast start"
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-xerror",
                "-i", str(film), "-map", "0:v", "-map", "0:a",
                "-f", "null", "-"], check=True)
levels = subprocess.run([
    "ffmpeg", "-hide_banner", "-i", str(film), "-af",
    "loudnorm=I=-16:TP=-1.5:LRA=8:print_format=json",
    "-vn", "-sn", "-f", "null", "-"],
    check=True, text=True, capture_output=True)
match = re.search(r'\{\s*"input_i".*?\}', levels.stderr, re.S)
assert match, "Missing audio-level measurement"
stats = json.loads(match.group())
assert -18 <= float(stats["input_i"]) <= -14, stats
assert float(stats["input_tp"]) < -0.5, stats
report = {
    "durationSeconds": float(probe["format"]["duration"]),
    "dimensions": [1280, 720], "fps": 25,
    "videoCodec": video["codec_name"], "pixelFormat": video["pix_fmt"],
    "audioCodec": audio["codec_name"], "audioChannels": audio["channels"],
    "captionCues": cue_count, "maximumCaptionCharactersPerSecond": round(max_cps, 2),
    "fullDecode": "passed", "fastStart": True, "audioLevels": stats,
    "bytes": film.stat().st_size, "sha256": hashlib.sha256(data).hexdigest(),
    "speechEndWithinEachScene": [round(t["speechEnd"], 3) for t in timings],
    "limits": "Automated media and visual inspection; no human listening session or physical hotel display test.",
}
(DOC / "verification.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
