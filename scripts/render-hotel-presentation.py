"""Render the approved English sales film without changing the application.

Requires Python 3.11+, Pillow, piper and ffmpeg on PATH. Download the voice
specified in docs/hotel-presentation/production-notes.md before running.
Intermediate audio and images stay outside version control.
"""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import hashlib
import json
import math
import re
import subprocess
import textwrap
import wave

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs/hotel-presentation"
WORK = ROOT / "generated-artifacts/hotel-presentation"
MODEL = WORK / "model/en_US-ljspeech-high.onnx"
SPEC = json.loads((DOC / "scenes.json").read_text())
W, H, FPS, SECONDS = 1280, 720, 25, 15
WHITE = "#f7f5fc"
MUTED = "#b8b1cc"
PURPLE = "#bca5ff"
TEAL = "#79e2cd"
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")


def font(size, bold=False):
    return ImageFont.truetype(str(FONT_DIR / (
        "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")), size)


def run(args, **kwargs):
    return subprocess.run([str(a) for a in args], check=True, **kwargs)


def duration(file):
    return float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(file)], text=True))


def caption_chunks(text):
    """Break only at word boundaries, with sentence/punctuation preference."""
    output = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        current = ""
        for word in sentence.split():
            if current and len(current) + len(word) + 1 > 76:
                output.append(current)
                current = ""
            current = (current + " " + word).strip()
        if current:
            output.append(current)
    return output


def speak_scene(scene):
    folder = WORK / "audio" / scene["id"]
    folder.mkdir(parents=True, exist_ok=True)
    chunks = caption_chunks(scene["narration"])
    files = []
    for i, text in enumerate(chunks):
        out = folder / f"{i:02}.wav"
        # Keep pronunciation substitutions separate from the displayed script.
        spoken = text.replace("StreamDeck", "Stream Deck").replace(
            "FIAS", "F I A S").replace("Wi-Fi", "why fie").replace(
            "PMS", "P M S").replace("YouTube", "You Tube")
        signature = hashlib.sha256(spoken.encode()).hexdigest()
        stamp = out.with_suffix(".sha256")
        if not out.exists() or not stamp.exists() or stamp.read_text() != signature:
            run(["piper", "--model", MODEL, "--output_file", out,
                 "--length_scale", "0.96", "--sentence_silence", "0.08"],
                input=spoken.encode(), stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE)
            stamp.write_text(signature)
        files.append(out)
    lengths = [duration(file) for file in files]
    total = sum(lengths)
    # Speech starts 0.45s into the scene and ends by 14.1s.
    tempo = max(0.88, total / 13.65)
    if tempo > 1.30:
        raise ValueError(f"Scene {scene['id']} needs a shorter script: {tempo=}")
    concat = folder / "concat.txt"
    concat.write_text("\n".join(f"file '{f.name}'" for f in files))
    target = WORK / "audio" / f"{scene['id']}.wav"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
         "-f", "concat", "-safe", "0", "-i", concat,
         "-af", f"aresample=44100,atempo={tempo:.7f},adelay=450,apad,"
         "atrim=end_sample=661500,asetpts=N/SR/TB",
         "-ar", "44100", "-ac", "1", target])
    if abs(duration(target) - SECONDS) > .001:
        raise ValueError(f"Scene {scene['id']} audio is not exactly fifteen seconds")
    cues = []
    cursor = 0.45
    for text, length in zip(chunks, lengths):
        end = cursor + length / tempo
        cues.append({"start": cursor, "end": end, "text": text})
        cursor = end
    return {"id": scene["id"], "sourceSeconds": total,
            "tempo": tempo, "speechEnd": cursor, "cues": cues}


def icon(draw, name, cx, cy, color, scale=1):
    """Simple geometric diagram symbols, never represented as actual app UI."""
    def box(x0, y0, x1, y1, radius=7, fill=None, outline=color, width=3):
        draw.rounded_rectangle((cx+x0*scale, cy+y0*scale,
                               cx+x1*scale, cy+y1*scale),
                              radius=radius, fill=fill,
                              outline=outline, width=width)

    def line(points, width=3):
        draw.line([(cx+x*scale, cy+y*scale) for x, y in points],
                  fill=color, width=width, joint="curve")

    if name == "phone":
        box(-20, -33, 20, 33, 9)
        line([(-7, -24), (7, -24)])
        line([(-5, 24), (5, 24)])
        draw.polygon([(cx-7, cy-12), (cx+12, cy), (cx-7, cy+12)], fill=color)
    elif name == "qr":
        for x, y in [(-29, -29), (7, -29), (-29, 7)]:
            box(x, y, x+22, y+22, 2)
            box(x+7, y+7, x+15, y+15, 1, fill=color)
        for x, y in [(8, 8), (23, 8), (8, 23), (24, 24), (0, 0)]:
            box(x, y, x+7, y+7, 1, fill=color)
    elif name == "video":
        box(-35, -26, 35, 26)
        draw.polygon([(cx-8, cy-13), (cx+15, cy), (cx-8, cy+13)], fill=color)
    elif name == "chat":
        box(-32, -24, 32, 20, 10)
        line([(-18, 20), (-18, 31), (-3, 20)])
        for x in [-15, 0, 15]:
            draw.ellipse((cx+x-3, cy-5, cx+x+3, cy+1), fill=color)
    elif name == "shield":
        line([(0, -33), (29, -22), (26, 10), (16, 23), (0, 34),
              (-16, 23), (-26, 10), (-29, -22), (0, -33)], 3)
        line([(-13, 0), (-3, 11), (15, -12)], 4)
    elif name == "calling":
        box(-32, 7, 32, 29, 7)
        line([(-30, -8), (-22, -24), (22, -24), (31, -8)], 8)
        for x in [-12, 0, 12]:
            for y in [14, 22]:
                draw.ellipse((cx+x-2, cy+y-2, cx+x+2, cy+y+2), fill=color)
    elif name == "people":
        for x, y, r in [(0, -18, 12), (-25, -9, 8), (25, -9, 8)]:
            draw.ellipse((cx+x-r, cy+y-r, cx+x+r, cy+y+r),
                         outline=color, width=3)
        draw.arc((cx-23, cy-1, cx+23, cy+39), 180, 360, fill=color, width=3)
        draw.arc((cx-40, cy+1, cx-8, cy+31), 175, 275, fill=color, width=3)
        draw.arc((cx+8, cy+1, cx+40, cy+31), 265, 365, fill=color, width=3)
    elif name == "clock":
        draw.ellipse((cx-29, cy-29, cx+29, cy+29), outline=color, width=3)
        line([(0, -17), (0, 0), (16, 8)], 4)
    elif name == "building":
        box(-24, -32, 24, 32, 3)
        for x in [-13, 4]:
            for y in [-21, -5, 11]:
                box(x, y, x+8, y+8, 1, fill=color)
    elif name == "dining":
        line([(-20, -29), (-20, 29)], 4)
        line([(-30, -29), (-30, -8), (-10, -8), (-10, -29)], 3)
        line([(20, -29), (11, -8), (22, -8), (22, 29)], 4)
    elif name == "layers":
        for y in [-18, 0, 18]:
            line([(-32, y-4), (0, y-17), (32, y-4), (0, y+9), (-32, y-4)], 3)
    elif name == "sliders":
        for x, y in [(-22, -12), (0, 12), (22, -3)]:
            line([(x, -31), (x, 31)])
            box(x-7, y-5, x+7, y+5, 3, fill="#211830")
    elif name == "globe":
        draw.ellipse((cx-30, cy-30, cx+30, cy+30), outline=color, width=3)
        draw.ellipse((cx-13, cy-30, cx+13, cy+30), outline=color, width=3)
        line([(-28, -10), (28, -10)])
        line([(-28, 10), (28, 10)])
    else:
        box(-27, -32, 27, 32, 5)
        for y in [-17, 0, 17]:
            line([(-15, y), (-9, y+5), (-1, y-5)], 3)
            line([(7, y), (17, y)], 3)


ICONS = [
    ["globe", "chat", "video"], ["qr", "shield", "phone"],
    ["people", "dining", "chat"], ["globe", "layers", "video"],
    ["calling", "phone", "shield"], ["phone", "chat", "layers"],
    ["shield", "check", "check"], ["layers", "check", "people"],
    ["people", "building", "clock"], ["phone", "sliders", "check"],
    ["building", "phone", "people"], ["chat", "phone", "check"],
]
NOTES = [
    "A software-based experience on guests' phones",
    "Scanning identifies the room. Stay credentials still authenticate.",
    "Illustrative layout • links require setup • guests choose when to send",
    "Playback and casting depend on providers, devices and connectivity.",
    "Not a replacement for emergency calling or life-safety systems.",
    "Not a Wi-Fi network or captive-portal replacement.",
    "No content rights are granted by access to a link.",
    "Availability checks are advisory, not playback guarantees.",
    "Integration requires configuration, compatibility and working connections.",
    "Savings are not guaranteed. Compare full costs for your hotel.",
    "Proposed pilot process, not a built-in analytics feature.",
    "Ask your presenter for a live demonstration and pilot discussion.",
]


def fit(draw, text, size, width, bold=False):
    while draw.textlength(text, font=font(size, bold)) > width:
        size -= 1
    return font(size, bold)


def background():
    img = Image.new("RGB", (W, H))
    pix = img.load()
    for y in range(H):
        for x in range(W):
            glow = max(0, 1 - math.hypot((x-1030)/1000, (y-190)/700))
            pix[x, y] = (int(16+20*glow), int(13+12*glow), int(28+38*glow))
    d = ImageDraw.Draw(img)
    for x in range(60, 1280, 40):
        for y in range(90, 600, 40):
            d.ellipse((x, y, x+1, y+1), fill="#322640")
    d.line((60, 92, 1220, 92), fill="#3d3051")
    return img.convert("RGBA")


def layers_for_scene(scene, index):
    header = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(header)
    logo = Image.open(ROOT / "client/public/app-logo.png").convert("RGBA")
    logo.thumbnail((48, 48), Image.Resampling.LANCZOS)
    header.alpha_composite(logo, (60, 24))
    d.text((124, 29), "StreamDeck Mobile", fill=WHITE, font=font(25, True))
    d.text((124, 59), "HOTEL GUEST EXPERIENCE", fill=MUTED, font=font(11))
    chapter = scene["chapter"]
    d.text((1220, 45), chapter, anchor="rm", fill=TEAL, font=font(16, True))
    d.text((60, 128), scene["title"], fill=WHITE,
           font=fit(d, scene["title"], 62, 1160, True))
    d.text((62, 218), scene["subtitle"], fill=MUTED,
           font=fit(d, scene["subtitle"], 27, 1150))
    cards = []
    for j, label in enumerate(scene["cards"]):
        card = Image.new("RGBA", (362, 222))
        c = ImageDraw.Draw(card)
        c.rounded_rectangle((1, 1, 360, 220), 20, fill="#21192f",
                            outline="#56416f", width=2)
        c.text((23, 19), f"0{j+1}", fill="#8e77ac", font=font(15))
        c.ellipse((143, 25, 219, 101), fill="#322344")
        icon(c, ICONS[index][j], 181, 65, TEAL if j == 1 else PURPLE, 0.9)
        lines = textwrap.wrap(label, width=24)
        for line_index, line in enumerate(lines):
            c.text((181, 145 + 30*line_index - 15*(len(lines)-1)),
                   line, anchor="mm", fill=WHITE,
                   font=fit(c, line, 24, 330, True))
        c.line((28, 198, 332, 198), fill="#473657", width=2)
        cards.append(card)
    footer = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(footer)
    d.text((640, 562), NOTES[index], anchor="mm", fill=TEAL,
           font=fit(d, NOTES[index], 20, 1140))
    d.text((60, 696), "ENGLISH PRESENTATION  /  CONCEPTUAL ILLUSTRATIONS",
           fill="#8b809f", font=font(11))
    d.text((1220, 696), f"{index+1:02} / 12", anchor="ra",
           fill="#8b809f", font=font(11))
    return header, cards, footer


def caption_image(text):
    img = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(img)
    lines = textwrap.wrap(text, width=42)
    assert len(lines) <= 2, text
    d.rounded_rectangle((60, 596, 1220, 684), 13, fill=(8, 7, 16, 245))
    for i, line in enumerate(lines):
        d.text((640, 620 + i*33 + (16 if len(lines) == 1 else 0)),
               line, anchor="mm", fill=WHITE, font=font(27))
    return img


def ease(t):
    t = min(1, max(0, t))
    return 1 - (1-t)**3


def render(timings, preview=False):
    base = background()
    assets = [layers_for_scene(s, i) for i, s in enumerate(SPEC["scenes"])]
    caption_layers = [[caption_image(c["text"]) for c in t["cues"]]
                      for t in timings]
    output = WORK / "picture.mp4"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
           "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", "1280x720",
           "-framerate", "25", "-i", "-", "-an", "-c:v", "libx264",
           "-preset", "fast", "-crf", "27", "-pix_fmt", "yuv420p",
           "-threads", "2", "-movflags", "+faststart", output]
    process = None if preview else subprocess.Popen(
        [str(x) for x in cmd], stdin=subprocess.PIPE)
    stills = []
    try:
        for i in range(12):
            header, cards, footer = assets[i]
            frames = [200] if preview else range(SECONDS * FPS)
            for frame_no in frames:
                t = frame_no / FPS
                img = base.copy()
                img.alpha_composite(header, (0, round((1-ease(t/.7))*15)))
                for j, card in enumerate(cards):
                    reveal = ease((t-.25-j*.20)/.65)
                    if reveal > 0:
                        img.alpha_composite(card, (60+399*j, 298+round((1-reveal)*50)))
                    # A moving emphasis border makes the narrative flow visible.
                    if reveal >= 1 and j == min(2, int(max(0, t-1)/4.25)):
                        d = ImageDraw.Draw(img)
                        pulse = 2 + int((math.sin(t*1.6)+1)*1.2)
                        d.rounded_rectangle((60+399*j, 298, 421+399*j, 519),
                                            20, outline=PURPLE, width=pulse)
                img.alpha_composite(footer)
                d = ImageDraw.Draw(img)
                for j in range(2):
                    x = 428+399*j
                    d.line((x, 408, x+25, 408), fill="#80649c", width=2)
                    phase = (t*.25) % 1
                    dot = x + round(25*phase)
                    d.ellipse((dot-3, 405, dot+3, 411), fill=TEAL)
                # Scene and full-film progress bars remain inside the safe frame.
                d.rounded_rectangle((60, 580, 1220, 583), 1, fill="#3d3051")
                progress = ((i*SECONDS+t)/(12*SECONDS))*1160
                if progress > 0:
                    d.rectangle((60, 580, 60+progress, 583), fill=TEAL)
                for ci, cue in enumerate(timings[i]["cues"]):
                    if cue["start"] <= t < cue["end"]:
                        img.alpha_composite(caption_layers[i][ci])
                        break
                # Soft scene change; no unreadable hard flash.
                if t < .28 and i:
                    veil = Image.new("RGBA", (W, H), (16, 13, 28, int(150*(1-t/.28))))
                    img = Image.alpha_composite(img, veil)
                rgb = img.convert("RGB")
                if preview:
                    still = WORK / f"scene-{i+1:02}.jpg"
                    rgb.save(still, quality=90)
                    stills.append(rgb)
                else:
                    process.stdin.write(rgb.tobytes())
            print(f"Rendered scene {i+1}/12", flush=True)
    finally:
        if process:
            process.stdin.close()
            code = process.wait()
            if code:
                raise RuntimeError(f"Video encoder failed with {code}")
    if preview:
        sheet = Image.new("RGB", (1280, 1080), "#100d1c")
        for i, img in enumerate(stills):
            sheet.paste(img.resize((426, 240)), ((i%3)*426, (i//3)*270))
        sheet.save(WORK / "contact-sheet.jpg", quality=92)


def timestamp(seconds):
    millis = round(seconds*1000)
    return f"{millis//3600000:02}:{millis//60000%60:02}:{millis//1000%60:02},{millis%1000:03}"


def text_deliverables(timings):
    srt = []
    number = 1
    storyboard = ["# StreamDeck Mobile — script and timed animation storyboard",
                  "", "**English master · 3:00 · 16:9 · 720p · 25 fps**", "",
                  "All screens are conceptual illustrations, not live app recordings.",
                  "Local synthetic English narration. All scene times are final master times.", ""]
    for i, (scene, timing) in enumerate(zip(SPEC["scenes"], timings)):
        for cue in timing["cues"]:
            start, end = i*15+cue["start"], i*15+cue["end"]
            srt.extend([str(number), f"{timestamp(start)} --> {timestamp(end)}",
                        "\n".join(textwrap.wrap(cue["text"], width=42)), ""])
            number += 1
        storyboard.extend([
            f"## {i+1:02} · {i*15//60:02}:{i*15%60:02}–{(i+1)*15//60:02}:{(i+1)*15%60:02} · {scene['chapter']}",
            "", f"**On screen:** {scene['title']}  ",
            f"**Supporting line:** {scene['subtitle']}  ",
            f"**Cards:** {' → '.join(scene['cards'])}  ",
            f"**Visible qualification:** {NOTES[i]}", "",
            "**Narration**", "", scene["narration"], "",
            "**Storyboard / animation**", "", scene["visual"], "",
            "Final master: 0.00–0.70s heading reveal; 0.25–1.30s staggered card entrances; "
            "1.30–14.70s moving connectors and sequential emphasis; "
            "0.45s voice onset; speech finishes by 14.10s; hold to scene boundary. "
            "The closing scene holds its call to action through 03:00.", "",
            "**Optional short-clip generation prompt**", "", scene["prompt"], "",
        ])
    (DOC / "english-captions.srt").write_text("\n".join(srt))
    (DOC / "script-and-storyboard.md").write_text("\n".join(storyboard))


def assemble():
    audio_list = WORK / "audio/concat.txt"
    audio_list.write_text("\n".join(f"file '{s['id']}.wav'" for s in SPEC["scenes"]))
    voice = WORK / "narration.wav"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat",
         "-safe", "0", "-i", audio_list, "-af",
         "highpass=f=65,loudnorm=I=-16:TP=-1.5:LRA=8", voice])
    # Captions are already burned into the picture. Also provide an optional
    # selectable English subtitle track for players that support mov_text.
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
         "-i", WORK / "picture.mp4", "-i", voice,
         "-i", DOC / "english-captions.srt",
         "-map", "0:v", "-map", "1:a", "-map", "2:0",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "96k",
         "-ar", "48000", "-ac", "2", "-c:s", "mov_text",
         "-metadata:s:s:0", "language=eng",
         "-metadata:s:a:0", "language=eng",
         "-metadata", "title=StreamDeck Mobile — A clearer guest experience",
         "-t", "180", "-movflags", "+faststart",
         DOC / "streamdeck-hotel-presentation-720p.mp4"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--render-only", action="store_true")
    args = parser.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    timing_file = WORK / "timings.json"
    if args.render_only or args.preview:
        timings = json.loads(timing_file.read_text())
    else:
        if not MODEL.exists():
            raise SystemExit(f"Download the documented voice model first: {MODEL}")
        with ThreadPoolExecutor(max_workers=2) as pool:
            timings = list(pool.map(speak_scene, SPEC["scenes"]))
        timing_file.write_text(json.dumps(timings, indent=2))
        text_deliverables(timings)
    render(timings, args.preview)
    if not args.preview:
        assemble()


if __name__ == "__main__":
    main()
