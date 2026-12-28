#!/usr/bin/env python3
"""Build the corrected full demo and web highlights from the verified source.

The edit plan uses original source frame numbers. Keep the source hash check:
the frame-specific redaction masks must never be applied to a different video.
The highlight timecodes refer to the original recording and are remapped after
all cuts; this makes future highlight changes straightforward.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np

FFMPEG = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]


def purple(pixel):
    red, green, blue = map(float, pixel)
    return blue > green + 18 and red > green + 5 and blue > red + 15


def remove_appbar_icons(frame, icons):
    height, width = frame.shape[:2]
    for name, x, y, w, h in icons:
        end = x + w + (34 if name == "search" else 3)
        x0, x1 = max(0, x - 3), min(width, end)
        y0, y1 = max(0, y - 7), min(height, y + h + 7)
        sample_x = x - (14 if name == "search" else 12)
        rows = np.median(frame[y0:y1, sample_x:sample_x + 7], axis=1).astype(np.uint8)
        for j, row in enumerate(rows):
            if purple(row):
                frame[y0 + j, x0:x1] = row


def remove_prices(frame, prices):
    for name, x, y, w, h in prices:
        x0, x1 = max(0, x - 3), min(frame.shape[1], x + w + 5)
        y0, y1 = max(0, y - 3), min(1432, y + h + 3)
        if y1 <= y0:
            continue
        sample = frame[y0:y1, x0 - 9:x0 - 3]
        if not sample.size:
            continue
        rows = np.median(sample, axis=1)
        flat = np.max(np.ptp(sample.astype(float), axis=1), axis=1) < 25
        neutral = ((rows[:, 2] - rows[:, 1] < 46)
                   & ((rows[:, 1] < 88) | (rows[:, 1] > 180)))
        valid = flat & neutral
        if np.mean(valid) < .55:
            continue
        for j, row in enumerate(rows.astype(np.uint8)):
            if valid[j]:
                frame[y0 + j, x0:x1] = row


def remove_transition_details(frame, n):
    # The landing-page phone mockup also depicts the two old app-bar icons.
    if n < 51:
        color = np.median(frame[1038:1047, 220:306], axis=(0, 1))
        if purple(color):
            frame[1048:1086, 207:314] = np.median(
                frame[1048:1086, 316:327], axis=1).astype(np.uint8)[:, None, :]
    # The installation notification obscures most of those icons, but the
    # lower glyph tips are temporarily visible beneath it.
    if 2130 <= n <= 2175:
        for y in range(153, 219):
            color = np.median(frame[y, 224:236], axis=0)
            r, g, b = map(float, color)
            if b - g > 70 and r - g > 18 and g < 115:
                frame[y, 36:219] = color.astype(np.uint8)
    if n == 3593:
        for y in range(202, 249):
            color = np.median(frame[y, 157:168], axis=0)
            if purple(color):
                frame[y, 170:174] = color.astype(np.uint8)


def validate_video(path, width, height, expected_frames):
    result = subprocess.run([
        "ffprobe", "-v", "error", "-count_frames", "-show_entries",
        "stream=codec_type,width,height,nb_read_frames,pix_fmt,r_frame_rate",
        "-of", "json", str(path),
    ], capture_output=True, text=True, check=True)
    streams = json.loads(result.stdout)["streams"]
    if len(streams) != 1:
        raise RuntimeError(f"{path.name}: expected a silent video with one stream")
    video = streams[0]
    if (video["codec_type"], video["width"], video["height"],
            video["pix_fmt"], video["r_frame_rate"]) != ("video", width, height, "yuv420p", "24/1"):
        raise RuntimeError(f"{path.name}: unexpected video format: {video}")
    if expected_frames is not None and abs(int(video["nb_read_frames"]) - expected_frames) > 1:
        raise RuntimeError(f"{path.name}: unexpected frame count: {video}")
    print(f"{path.name}: {video['nb_read_frames']} frames, {width}x{height}, silent", flush=True)


def render_full(source, target, plan):
    width, height, fps = (plan[k] for k in ("width", "height", "fps"))
    frame_size = width * height * 3
    skip = {i for start, end in plan["cut_frames"] for i in range(start, end)}
    masks = {
        i: (icons, prices)
        for start, end, icons, prices in plan["mask_runs"]
        for i in range(start, end)
    }
    decoder = subprocess.Popen(
        # Normalize source PTS explicitly: the recording has one missing timestamp
        # at 78.875s. The fps filter fills it deterministically, while passthrough
        # prevents FFmpeg 8 from inserting an extra rawvideo frame.
        FFMPEG + ["-threads", "3", "-i", str(source), "-map", "0:v:0",
                  "-vf", f"fps={fps}:start_time=0:round=near", "-fps_mode", "passthrough",
                  "-frames:v", str(plan["frames"]), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE, bufsize=frame_size * 2)
    encoder = subprocess.Popen(
        FFMPEG + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-video_size", f"{width}x{height}",
                  "-framerate", str(fps), "-i", "-", "-an", "-c:v", "libx264",
                  "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p", "-threads", "5",
                  "-movflags", "+faststart", str(target)],
        stdin=subprocess.PIPE, bufsize=frame_size * 2)
    n = 0
    pending = None
    try:
        while True:
            if pending is None:
                data = decoder.stdout.read(frame_size)
            else:
                data, pending = pending, None
            if not data:
                break
            if len(data) != frame_size:
                raise RuntimeError("Incomplete decoded video frame")
            # At the one missing timestamp, the approved FFmpeg 7 edit used
            # the following frame rather than the previous one. Preserve that
            # exact choice independently of the installed FFmpeg version.
            if n == 1893:
                pending = decoder.stdout.read(frame_size)
                if len(pending) != frame_size:
                    raise RuntimeError("Missing frame after the timestamp gap")
                data = pending
            if n not in skip:
                if n in masks or n < 51 or 2130 <= n <= 2175 or n == 3593:
                    frame = np.frombuffer(data, dtype=np.uint8).reshape(height, width, 3).copy()
                    icons, prices = masks.get(n, ([], []))
                    remove_appbar_icons(frame, icons)
                    remove_prices(frame, prices)
                    remove_transition_details(frame, n)
                    data = frame.tobytes()
                encoder.stdin.write(data)
            n += 1
            if n % (fps * 20) == 0:
                print(f"Corrected source time {n / fps:.0f}s", flush=True)
    except BaseException:
        decoder.kill()
        encoder.kill()
        raise
    finally:
        decoder.stdout.close()
        encoder.stdin.close()
        decoder_status = decoder.wait()
        encoder_status = encoder.wait()
    if decoder_status or encoder_status or n != plan["frames"]:
        raise RuntimeError(f"Rendering failed: source frames {n}, decoder {decoder_status}, encoder {encoder_status}")
    validate_video(target, width, height, n - len(skip))


def render_highlights(source, target, poster, plan, work):
    fps = plan["fps"]
    cuts = plan["cut_frames"]

    def mapped(source_seconds):
        n = round(source_seconds * fps)
        return (n - sum(max(0, min(n, b) - a) for a, b in cuts)) / fps

    segments = plan["highlights_source_seconds"]
    expected = 0
    for i, (start, end, speed) in enumerate(segments):
        a, b = mapped(start), mapped(end)
        if a >= b or speed <= 0:
            raise RuntimeError(f"Invalid highlight {i}: {a}, {b}, {speed}")
        print(f"Highlight {i+1}: {a:.3f}s - {b:.3f}s, {speed}x", flush=True)
        expected += (b-a) / speed * fps
        subprocess.run(FFMPEG + [
            "-ss", str(a), "-i", str(source), "-t", str((b-a)/speed),
            "-vf", f"setpts=(PTS-STARTPTS)/{speed},scale=540:1140:flags=lanczos,fps=24,setsar=1",
            "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-threads", "3", str(work / f"clip{i:02}.mp4"),
        ], check=True)
    (work / "concat.txt").write_text("".join(
        f"file 'clip{i:02}.mp4'\n" for i in range(len(segments))))
    subprocess.run(FFMPEG + ["-f", "concat", "-safe", "0", "-i", str(work / "concat.txt"),
                             "-c", "copy", "-movflags", "+faststart", str(target)], check=True)
    # Individual clips round to whole frames; duration is approximately 33s.
    validate_video(target, 540, 1140, None)
    actual = float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(target)], text=True))
    if abs(actual - expected/fps) > 1:
        raise RuntimeError(f"Unexpected homepage duration: {actual:.2f}s")
    subprocess.run(FFMPEG + ["-ss", "0.5", "-i", str(target), "-frames:v", "1",
                             "-c:v", "libwebp", "-quality", "85", str(poster)], check=True)
    if not poster.is_file() or not poster.stat().st_size:
        raise RuntimeError("Homepage poster was not generated")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    plan = json.loads(Path(__file__).with_name("demo_edit_plan.json").read_text())
    source = args.source.resolve()
    target = args.output_dir.resolve()
    if not source.is_file():
        raise FileNotFoundError(f"Missing source recording: {source}")
    with source.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if digest != plan["source_sha256"]:
        raise RuntimeError("The source demo changed; review the frame masks and update demo_edit_plan.json before publishing")
    target.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target) as tmp:
        work = Path(tmp)
        full = work / "ownsfera_english.mp4"
        hero = work / "ownsfera_hero_web.mp4"
        poster = work / "hero-screen.webp"
        render_full(source, full, plan)
        render_highlights(full, hero, poster, plan, work)
        for p in (full, hero, poster):
            p.replace(target / p.name)


if __name__ == "__main__":
    main()
