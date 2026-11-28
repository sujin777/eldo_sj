/**
 * ELDO Off-Main-Thread PCM Capture AudioWorkletProcessor
 * Replaces deprecated ScriptProcessorNode for crisp, low-latency WAV capture
 * feeding SpeechBrain (ECAPA-TDNN) speaker verification.
 */
class EldoPcmRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = [];
    this._len = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    const copy = new Float32Array(ch.length);
    copy.set(ch);
    this._buf.push(copy);
    this._len += copy.length;

    // Flush ~2048 samples at a time to minimize message overhead while keeping meter responsive
    if (this._len >= 2048) {
      const merged = new Float32Array(this._len);
      let off = 0;
      let sum = 0;
      for (const b of this._buf) {
        merged.set(b, off);
        for (let i = 0; i < b.length; i++) sum += b[i] * b[i];
        off += b.length;
      }
      const rms = Math.sqrt(sum / merged.length);
      this.port.postMessage({ samples: merged, rms }, [merged.buffer]);
      this._buf = [];
      this._len = 0;
    }
    return true;
  }
}

registerProcessor("eldo-pcm-recorder", EldoPcmRecorderProcessor);
