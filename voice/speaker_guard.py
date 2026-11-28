#!/usr/bin/env python3
"""
ELDO Owner-Only Voice Guard — SpeechBrain (ECAPA-TDNN) + Gemini Direct Audio Backend

Architecture (3-Stage Security Pipeline):
  1. Enrollment: Record owner's voice (5~10s WAV) -> compute & store ECAPA-TDNN embedding
     using `speechbrain/spkrec-ecapa-voxceleb`.
  2. Gate 1 (Speaker Verification): Incoming browser WAV -> cosine similarity against enrolled
     owner embedding. If score < threshold (default 0.35), BLOCK immediately.
  3. Gate 2 (Gemini Direct Audio): Verified WAV -> sent directly to Gemini (`google-genai`)
     for simultaneous Korean/English transcription, replay-attack wake-word verification,
     and structured calendar / ELDO browser command intent extraction.

Modes:
  - Hot HTTP microservice (recommended for instant verification):
      python voice/speaker_guard.py serve --host 127.0.0.1 --port 8766
  - One-shot CLI (used automatically when microservice is not running):
      python voice/speaker_guard.py status
      python voice/speaker_guard.py enroll <wav_path> [--label owner]
      python voice/speaker_guard.py verify <wav_path> [--threshold 0.35] [--gemini]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

MODEL_SOURCE = "speechbrain/spkrec-ecapa-voxceleb"
DEFAULT_THRESHOLD = 0.35
SAMPLE_RATE = 16000


def resolve_voice_dir(custom_dir: Optional[str] = None) -> Path:
    if custom_dir:
        d = Path(custom_dir)
    elif os.environ.get("ELDO_VOICE_DIR"):
        d = Path(os.environ["ELDO_VOICE_DIR"])
    elif os.environ.get("ELDO_ASSISTANT_HOME"):
        d = Path(os.environ["ELDO_ASSISTANT_HOME"]) / "voice"
    else:
        connect_home = os.environ.get("CONNECT_AI_HOME") or str(Path.home() / ".connect-ai")
        d = Path(connect_home) / "assistant" / "voice"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _ensure_torchaudio_compat() -> None:
    """Compatibility shim for SpeechBrain on newer torchaudio versions (>=2.6/2.9)."""
    try:
        import torchaudio  # type: ignore

        if not hasattr(torchaudio, "list_audio_backends"):
            torchaudio.list_audio_backends = lambda: ["soundfile"]  # type: ignore[attr-defined]
    except Exception:
        pass


def load_audio_mono_16k(audio_path: str):
    """Load WAV/audio file into a 1D float32 torch tensor at 16kHz mono (Windows-safe)."""
    import numpy as np
    import torch

    waveform_np = None
    sr = SAMPLE_RATE

    # 1) Try standard library wave first (100% zero-C-backend issues for PCM WAV from browser)
    try:
        with wave.open(audio_path, "rb") as wf:
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            sr = wf.getframerate()
            frames = wf.readframes(wf.getnframes())
            if sampwidth == 2:
                arr = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            elif sampwidth == 4:
                arr = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
            elif sampwidth == 1:
                arr = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
            else:
                arr = None
            if arr is not None:
                if channels > 1:
                    arr = arr.reshape(-1, channels).mean(axis=1)
                waveform_np = arr
    except Exception:
        waveform_np = None

    # 2) Fallback to soundfile (supports FLAC/OGG/float WAV)
    if waveform_np is None:
        try:
            import soundfile as sf  # type: ignore

            data, sr = sf.read(audio_path, dtype="float32", always_2d=True)
            waveform_np = data.mean(axis=1)
        except Exception:
            waveform_np = None

    # 3) Fallback to torchaudio
    if waveform_np is None:
        _ensure_torchaudio_compat()
        import torchaudio  # type: ignore

        wav, sr = torchaudio.load(audio_path)
        if wav.shape[0] > 1:
            wav = wav.mean(dim=0, keepdim=True)
        tensor = wav.squeeze(0).to(torch.float32)
    else:
        tensor = torch.from_numpy(waveform_np.astype(np.float32))

    # Resample to 16kHz if needed
    if sr != SAMPLE_RATE:
        try:
            import torchaudio  # type: ignore

            tensor = torchaudio.functional.resample(tensor.unsqueeze(0), sr, SAMPLE_RATE).squeeze(0)
        except Exception:
            # Linear interpolation fallback if torchaudio resample unavailable
            new_len = max(1, int(round(tensor.numel() * SAMPLE_RATE / float(sr))))
            tensor = torch.nn.functional.interpolate(
                tensor.view(1, 1, -1), size=new_len, mode="linear", align_corners=False
            ).view(-1)

    if tensor.numel() < int(SAMPLE_RATE * 0.25):
        raise ValueError("Audio clip is too short (< 0.25s). Please record at least 1 second.")

    # Energy-based VAD: trim leading/trailing silence & ambient fan hum so ECAPA-TDNN focuses on speech
    tensor = trim_silence(tensor, SAMPLE_RATE)

    # Peak normalize lightly to handle quiet microphones without amplifying pure silence
    peak = float(tensor.abs().max().item())
    if peak < 1e-4:
        raise ValueError("Audio clip appears silent. Please check your microphone.")
    if peak > 0.0:
        tensor = tensor / max(peak, 1e-6) * 0.95

    return tensor, SAMPLE_RATE


def trim_silence(tensor, sr: int = SAMPLE_RATE, frame_ms: int = 30, pad_ms: int = 120):
    """Lightweight energy-based Voice Activity Detection (VAD) to remove leading/trailing silence."""
    import torch

    n = tensor.numel()
    frame_len = max(1, int(sr * frame_ms / 1000))
    if n <= frame_len * 4:
        return tensor

    num_frames = n // frame_len
    frames = tensor[: num_frames * frame_len].view(num_frames, frame_len)
    rms = torch.sqrt(torch.mean(frames * frames, dim=1) + 1e-12)
    peak_rms = float(rms.max().item())
    if peak_rms < 1e-4:
        return tensor

    # Adaptive threshold: 10% of peak RMS (floored at 0.004)
    thresh = max(0.004, peak_rms * 0.10)
    active = (rms >= thresh).nonzero(as_tuple=False).view(-1)
    if active.numel() == 0:
        return tensor

    pad_frames = max(1, int(pad_ms / frame_ms))
    start_f = max(0, int(active[0].item()) - pad_frames)
    end_f = min(num_frames, int(active[-1].item()) + 1 + pad_frames)
    trimmed = tensor[start_f * frame_len : min(n, end_f * frame_len)]
    # Keep original if aggressive trim would make clip shorter than 0.4s
    return trimmed if trimmed.numel() >= int(sr * 0.4) else tensor


class SpeechBrainSpeakerGuard:
    """Lazy-loading SpeechBrain ECAPA-TDNN speaker verification engine."""

    def __init__(self, voice_dir: Optional[str] = None):
        self.voice_dir = resolve_voice_dir(voice_dir)
        self.model_dir = self.voice_dir / "pretrained_models" / "spkrec-ecapa-voxceleb"
        self.embedding_file = self.voice_dir / "owner_embedding.pt"
        self.wav_file = self.voice_dir / "owner_voice.wav"
        self.meta_file = self.voice_dir / "voiceprint.json"
        self._verifier = None

    def _get_verifier(self):
        if self._verifier is not None:
            return self._verifier
        _ensure_torchaudio_compat()
        # Windows without Developer Mode symlink privileges: SpeechBrain LocalStrategy.COPY avoids WinError 1314
        from speechbrain.inference.speaker import SpeakerRecognition  # type: ignore

        kwargs: Dict[str, Any] = {
            "source": MODEL_SOURCE,
            "savedir": str(self.model_dir),
        }
        try:
            from speechbrain.utils.fetching import LocalStrategy  # type: ignore

            kwargs["local_strategy"] = LocalStrategy.COPY
        except Exception:
            pass

        self._verifier = SpeakerRecognition.from_hparams(**kwargs)
        return self._verifier

    def compute_embedding(self, audio_path: str):
        import torch

        waveform, _ = load_audio_mono_16k(audio_path)
        verifier = self._get_verifier()
        with torch.no_grad():
            emb = verifier.encode_batch(waveform.unsqueeze(0))
            emb = emb.squeeze().to(torch.float32)
            emb = torch.nn.functional.normalize(emb, p=2, dim=-1)
        return emb, float(waveform.numel()) / float(SAMPLE_RATE)

    def read_meta(self) -> Dict[str, Any]:
        if not self.meta_file.exists():
            return {}
        try:
            return json.loads(self.meta_file.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def status(self) -> Dict[str, Any]:
        import importlib.util

        meta = self.read_meta()
        has_sb = bool(importlib.util.find_spec("speechbrain"))
        has_torch = bool(importlib.util.find_spec("torch"))
        has_genai = bool(importlib.util.find_spec("google.genai"))
        return {
            "ok": True,
            "engine": "speechbrain-ecapa-tdnn",
            "model": MODEL_SOURCE,
            "speechbrainInstalled": has_sb,
            "torchInstalled": has_torch,
            "geminiSdkInstalled": has_genai,
            "geminiApiKeyConfigured": bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")),
            "modelCached": self.model_dir.exists() and any(self.model_dir.iterdir()),
            "enrolled": self.embedding_file.exists(),
            "voiceDir": str(self.voice_dir),
            "owner": meta if meta else None,
        }

    def enroll(self, audio_path: str, label: str = "owner", append: bool = False) -> Dict[str, Any]:
        import torch

        emb, duration_sec = self.compute_embedding(audio_path)
        meta = self.read_meta() if append else {}
        prev_count = int(meta.get("sampleCount", 0)) if append and self.embedding_file.exists() else 0

        if prev_count > 0 and self.embedding_file.exists():
            prev_emb = torch.load(self.embedding_file, map_location="cpu", weights_only=True).to(torch.float32)
            combined = (prev_emb * prev_count + emb) / float(prev_count + 1)
            final_emb = torch.nn.functional.normalize(combined, p=2, dim=-1)
            sample_count = prev_count + 1
        else:
            final_emb = emb
            sample_count = 1

        torch.save(final_emb.cpu(), self.embedding_file)
        try:
            shutil.copyfile(audio_path, self.wav_file)
        except Exception:
            pass

        now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
        next_meta = {
            "label": label or "owner",
            "model": MODEL_SOURCE,
            "embeddingDim": int(final_emb.numel()),
            "sampleCount": sample_count,
            "lastDurationSec": round(duration_sec, 2),
            "enrolledAt": meta.get("enrolledAt") or now_iso,
            "updatedAt": now_iso,
        }
        self.meta_file.write_text(json.dumps(next_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        return {
            "ok": True,
            "enrolled": True,
            "engine": "speechbrain-ecapa-tdnn",
            "model": MODEL_SOURCE,
            **next_meta,
        }

    def reset(self) -> Dict[str, Any]:
        removed: List[str] = []
        for f in (self.embedding_file, self.wav_file, self.meta_file):
            if f.exists():
                f.unlink()
                removed.append(f.name)
        return {"ok": True, "enrolled": False, "removed": removed}

    def verify(self, audio_path: str, threshold: float = DEFAULT_THRESHOLD) -> Dict[str, Any]:
        import torch

        if not self.embedding_file.exists():
            return {
                "ok": False,
                "verified": False,
                "score": 0.0,
                "threshold": float(threshold),
                "engine": "speechbrain-ecapa-tdnn",
                "model": MODEL_SOURCE,
                "reason": "NOT_ENROLLED",
                "message": "본인 목소리가 아직 등록되지 않았습니다. 먼저 목소리를 등록해 주세요.",
            }

        incoming_emb, duration_sec = self.compute_embedding(audio_path)
        enrolled_emb = torch.load(self.embedding_file, map_location="cpu", weights_only=True).to(torch.float32)
        score = float(
            torch.nn.functional.cosine_similarity(
                enrolled_emb.unsqueeze(0), incoming_emb.unsqueeze(0), dim=-1
            ).item()
        )
        verified = score >= float(threshold)
        return {
            "ok": True,
            "verified": verified,
            "score": round(score, 4),
            "threshold": float(threshold),
            "durationSec": round(duration_sec, 2),
            "engine": "speechbrain-ecapa-tdnn",
            "model": MODEL_SOURCE,
            "reason": "OWNER_VERIFIED" if verified else "SPEAKER_MISMATCH",
            "message": (
                f"본인 목소리 인증 통과 (유사도 {score:.3f} >= {threshold:.2f})"
                if verified
                else f"본인 목소리가 아닙니다. 실행 차단됨 (유사도 {score:.3f} < {threshold:.2f})"
            ),
        }


def analyze_audio_with_gemini(
    audio_path: str,
    model: str = "gemini-2.5-flash",
    wake_words: Optional[List[str]] = None,
    require_wake_word: bool = True,
    timezone_label: str = "Asia/Seoul",
) -> Dict[str, Any]:
    """Send verified WAV audio directly to Gemini (`google-genai`) for STT + Calendar/Command intent."""
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        return {"ok": False, "skipped": True, "reason": "NO_GEMINI_API_KEY"}

    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    now_local = dt.datetime.now()
    today_str = now_local.strftime("%Y-%m-%d")
    weekday_ko = ["월", "화", "수", "목", "금", "토", "일"][now_local.weekday()]
    wake_list = wake_words or ["엘도", "eldo", "오늘"]

    system_prompt = (
        "너는 ELDO 브라우저의 본인 음성 인증 비서야. 사용자가 말한 오디오를 정확히 받아쓰고(transcript), "
        "의도를 JSON 객체 1개로만 반환해.\n"
        f"- 현재 날짜: {today_str} ({weekday_ko}요일), 시간대: {timezone_label}\n"
        f"- 리플레이 공격 방지 호출어 목록: {', '.join(wake_list)}\n"
        f"- 호출어 필수 여부: {'필수' if require_wake_word else '선택'}\n"
        "반드시 아래 JSON 스키마만 출력해 (코드펜스 없이 순수 JSON):\n"
        "{\n"
        '  "transcript": "받아쓴 원문",\n'
        '  "wakeWordMatched": true/false,\n'
        '  "intent": "calendar_add | calendar_list | calendar_delete | calendar_update | assistant_command",\n'
        '  "calendar": {\n'
        '    "title": "일정 제목 (없으면 빈 문자열)",\n'
        '    "date": "YYYY-MM-DD (상대 날짜인 오늘/내일/모레를 실제 날짜로 변환)",\n'
        '    "startTime": "HH:MM (24시간제, 없으면 빈 문자열)",\n'
        '    "endTime": "HH:MM (없으면 빈 문자열)",\n'
        '    "location": "장소 (없으면 빈 문자열)",\n'
        '    "notes": "메모 (없으면 빈 문자열)",\n'
        '    "query": "조회/삭제 대상 키워드"\n'
        "  },\n"
        '  "command": "일정이 아닌 일반 지시사항 (예: 유튜브 열어줘, 북마크 찾아줘)",\n'
        '  "reply": "사용자에게 보여줄 자연스러운 한국어 안내 문장"\n'
        "}"
    )

    wav_bytes = Path(audio_path).read_bytes()
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model,
        contents=[
            system_prompt,
            types.Part.from_bytes(data=wav_bytes, mime_type="audio/wav"),
        ],
        config=types.GenerateContentConfig(
            temperature=0.1,
            response_mime_type="application/json",
        ),
    )

    raw_text = (response.text or "").strip()
    if raw_text.startswith("```"):
        raw_text = raw_text.strip("`").lstrip("json").strip()
    parsed = json.loads(raw_text)
    return {"ok": True, "model": model, "parsed": parsed}


def create_fastapi_app(voice_dir: Optional[str] = None):
    from fastapi import FastAPI, File, Form, UploadFile  # type: ignore
    from fastapi.middleware.cors import CORSMiddleware  # type: ignore

    guard = SpeechBrainSpeakerGuard(voice_dir)
    app = FastAPI(title="ELDO SpeechBrain (ECAPA-TDNN) Voice Guard", version="1.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health():
        return guard.status()

    @app.post("/enroll")
    async def api_enroll(
        audio: UploadFile = File(...),
        label: str = Form("owner"),
        append: bool = Form(False),
    ):
        suffix = Path(audio.filename or "voice.wav").suffix or ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(await audio.read())
            tmp_path = tmp.name
        try:
            return guard.enroll(tmp_path, label=label, append=append)
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    @app.post("/reset")
    def api_reset():
        return guard.reset()

    @app.post("/verify")
    async def api_verify(
        audio: UploadFile = File(...),
        threshold: float = Form(DEFAULT_THRESHOLD),
        run_gemini: bool = Form(False),
        gemini_model: str = Form("gemini-2.5-flash"),
        require_wake_word: bool = Form(True),
        wake_words: str = Form("엘도,eldo,오늘"),
    ):
        suffix = Path(audio.filename or "cmd.wav").suffix or ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(await audio.read())
            tmp_path = tmp.name
        try:
            ver = guard.verify(tmp_path, threshold=threshold)
            out: Dict[str, Any] = {"verification": ver, "gemini": None}
            if ver.get("verified") and run_gemini:
                try:
                    ww = [w.strip() for w in wake_words.split(",") if w.strip()]
                    out["gemini"] = analyze_audio_with_gemini(
                        tmp_path,
                        model=gemini_model,
                        wake_words=ww,
                        require_wake_word=require_wake_word,
                    )
                except Exception as exc:
                    out["gemini"] = {"ok": False, "error": str(exc)}
            return out
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    return app


def main() -> int:
    parser = argparse.ArgumentParser(description="ELDO SpeechBrain ECAPA-TDNN Voice Guard")
    parser.add_argument("--voice-dir", default=None, help="Override voiceprint directory")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="Inspect SpeechBrain and enrollment status")
    sub.add_parser("reset", help="Delete enrolled owner voiceprint")
    sub.add_parser("warmup", help="Download and verify SpeechBrain ECAPA-TDNN model")

    p_en = sub.add_parser("enroll", help="Enroll owner voice from a WAV file")
    p_en.add_argument("audio_path")
    p_en.add_argument("--label", default="owner")
    p_en.add_argument("--append", action="store_true")

    p_ver = sub.add_parser("verify", help="Verify incoming WAV against enrolled owner voice")
    p_ver.add_argument("audio_path")
    p_ver.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD)
    p_ver.add_argument("--gemini", action="store_true")
    p_ver.add_argument("--gemini-model", default="gemini-2.5-flash")
    p_ver.add_argument("--require-wake-word", action="store_true")
    p_ver.add_argument("--wake-words", default="엘도,eldo,오늘")

    p_srv = sub.add_parser("serve", help="Run persistent FastAPI microservice")
    p_srv.add_argument("--host", default="127.0.0.1")
    p_srv.add_argument("--port", type=int, default=8766)

    args = parser.parse_args()
    guard = SpeechBrainSpeakerGuard(args.voice_dir)

    if args.cmd == "status":
        print(json.dumps(guard.status(), ensure_ascii=False))
        return 0

    if args.cmd == "reset":
        print(json.dumps(guard.reset(), ensure_ascii=False))
        return 0

    if args.cmd == "warmup":
        guard._get_verifier()
        print(json.dumps({"ok": True, **guard.status()}, ensure_ascii=False))
        return 0

    if args.cmd == "enroll":
        res = guard.enroll(args.audio_path, label=args.label, append=args.append)
        print(json.dumps(res, ensure_ascii=False))
        return 0

    if args.cmd == "verify":
        ver = guard.verify(args.audio_path, threshold=args.threshold)
        out: Dict[str, Any] = {"verification": ver, "gemini": None}
        if ver.get("verified") and args.gemini:
            try:
                ww = [w.strip() for w in args.wake_words.split(",") if w.strip()]
                out["gemini"] = analyze_audio_with_gemini(
                    args.audio_path,
                    model=args.gemini_model,
                    wake_words=ww,
                    require_wake_word=args.require_wake_word,
                )
            except Exception as exc:
                out["gemini"] = {"ok": False, "error": str(exc)}
        print(json.dumps(out, ensure_ascii=False))
        return 0

    if args.cmd == "serve":
        import uvicorn  # type: ignore

        app = create_fastapi_app(args.voice_dir)
        uvicorn.run(app, host=args.host, port=args.port, log_level="info")
        return 0

    return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        raise SystemExit(1)
