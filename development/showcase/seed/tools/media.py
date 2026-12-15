"""Makes the file-formats workspace's audio, video and legacy Word files on a Mac.

    cd development/showcase/seed && uv run --with imageio-ffmpeg --with pillow python tools/media.py

They need tools the seed pod does not have (`say`, `afconvert`, `textutil`, ffmpeg),
so the files are kept in ``fixtures/formats`` and copied from there by ``formats.py``.
The people, numbers and addresses are the generator's (see ``common.py``).
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from formats import MEETING, MEMO, VOICEMAIL

OUT = Path(__file__).resolve().parent.parent / "fixtures" / "formats"


def run(*command: str) -> None:
    subprocess.run(command, check=True, capture_output=True)


def speech(text: str, voice: str, into: Path) -> Path:
    aiff = into / "speech.aiff"
    run("say", "-v", voice, "-r", "165", "-o", str(aiff), text)
    return aiff


def slide(lines: list[str], into: Path) -> Path:
    image = Image.new("RGB", (1280, 720), "white")
    draw = ImageDraw.Draw(image)
    title, body = ImageFont.load_default(size=56), ImageFont.load_default(size=36)
    draw.text((80, 80), lines[0], fill="black", font=title)
    for n, line in enumerate(lines[1:]):
        draw.text((80, 220 + n * 64), line, fill="black", font=body)
    path = into / "slide.png"
    image.save(path)
    return path


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        aiff = speech(VOICEMAIL, "Samantha", work)
        run("afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", str(aiff), str(OUT / "voicemail.wav"))
        run("afconvert", "-f", "m4af", "-d", "aac", "-b", "32000", str(aiff), str(OUT / "voicemail.m4a"))

        talk = speech(MEETING["speech"], "Daniel", work)
        picture = slide(MEETING["slide"], work)
        run(imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loop", "1", "-i", str(picture), "-i", str(talk),
            "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", "1",
            "-c:a", "aac", "-b:a", "48k", "-shortest", "-movflags", "+faststart", str(OUT / "team_meeting.mp4"))

        html = work / "memo.html"
        html.write_text("<html><body>" + "".join(f"<p>{line}</p>" for line in MEMO) + "</body></html>")
        run("textutil", "-convert", "doc", str(html), "-output", str(OUT / "legacy_memo.doc"))
    for path in sorted(OUT.iterdir()):
        print(f"{path.stat().st_size:>8} {path.name}")


if __name__ == "__main__":
    main()
