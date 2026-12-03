# Production notes and reproducibility

## English master

The delivered film uses edited, programmatic 2D motion graphics, the supplied app logo, and locally generated synthetic narration. It does not use customer data, third-party programme artwork, stock music, or generated footage that could be mistaken for a recording of the real app. The six-second generation prompts in the storyboard are reusable alternatives for a future editor; they are not claimed to be the source of the final master.

No application behavior, hotel records, production settings, or public deployment is changed by this presentation.

## Voice source

The managed narration route was unavailable. The connected ElevenLabs API key did not permit voice listing, and its account rejected the selected voice because it required a paid plan. No ElevenLabs audio is included in the master.

The final narrator uses **Piper**, with **en_US-ljspeech-high**. This is synthetic narration, not a human voiceover recording or an endorsement by the original dataset reader.

- Model card: https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD
- Model repository metadata lists MIT: https://huggingface.co/rhasspy/piper-voices
- Model card identifies the dataset as public domain.
- Dataset statement: https://keithito.com/LJ-Speech-Dataset/ — recordings, text and annotations are stated to be public domain in the US; the page notes jurisdictional differences.
- Do not substitute another Piper voice without checking its own model card and dataset terms. In particular, the Lessac model card points to research-only source terms, so it was **not** used.

These source statements are provenance, not a claim of universal legal clearance. No third-party content-licensing assurances are made in the film.

## Re-render

Dependencies: Python 3.11+, Pillow (see root `pyproject.toml`), `piper` from the `piper-tts` system package, FFmpeg with libx264/AAC, and the DejaVu Sans fonts available at `/usr/share/fonts/truetype/dejavu`.

From the repository root:

```sh
mkdir -p generated-artifacts/hotel-presentation/model
curl -fL -o generated-artifacts/hotel-presentation/model/en_US-ljspeech-high.onnx \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx
curl -fL -o generated-artifacts/hotel-presentation/model/en_US-ljspeech-high.onnx.json \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx.json
python3 scripts/render-hotel-presentation.py
python3 scripts/render-hotel-presentation.py --preview
```

The voice model and intermediate audio/frames are intentionally excluded from Git. The compact final MP4 and text deliverables are retained with the presentation sources. No ongoing connection to ElevenLabs is needed to play the video or re-render it.

Edit `scenes.json` for approved copy and prompts, and `scripts/render-hotel-presentation.py` for visual layout. The renderer generates short caption-aligned speech chunks, measures their real duration, fits them to each fifteen-second scene without pitch-shifting, then adds a readable closing hold. It stops rather than exceeding a 30% speech speed increase.

The final film has burned-in captions. It also includes a selectable English subtitle track and a separate SRT; leave selectable captions disabled during normal playback to avoid showing captions twice.
