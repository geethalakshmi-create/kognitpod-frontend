export class BrowserAudioCapture {
  constructor({ mediaDevices = globalThis.navigator?.mediaDevices ?? null, Recorder = globalThis.MediaRecorder ?? null } = {}) {
    this.mediaDevices = mediaDevices;
    this.Recorder = Recorder;
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
    this.audioContext = null;
    this.levelFrame = null;
    this.levelAnalyser = null;
  }

  static isSupported() {
    return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
  }

  async start({ onLevel = () => {}, onState = () => {} } = {}) {
    if (!this.mediaDevices?.getUserMedia || !this.Recorder) {
      throw new Error("Microphone recording is not supported in this browser.");
    }

    this.stream = await this.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });

    const preferredType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
      .find((type) => this.Recorder.isTypeSupported?.(type));
    this.recorder = preferredType
      ? new this.Recorder(this.stream, { mimeType: preferredType })
      : new this.Recorder(this.stream);
    this.chunks = [];
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data?.size) this.chunks.push(event.data);
    });
    this.recorder.addEventListener("start", () => onState("recording"));
    this.recorder.addEventListener("pause", () => onState("paused"));
    this.recorder.addEventListener("resume", () => onState("recording"));
    this.recorder.start(1000);
    this.startLevelMeter(onLevel);
  }

  startLevelMeter(onLevel) {
    const AudioContextConstructor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextConstructor || !this.stream) return;

    try {
      this.audioContext = new AudioContextConstructor();
      const source = this.audioContext.createMediaStreamSource(this.stream);
      this.levelAnalyser = this.audioContext.createAnalyser();
      this.levelAnalyser.fftSize = 256;
      source.connect(this.levelAnalyser);
      const samples = new Uint8Array(this.levelAnalyser.fftSize);
      const measure = () => {
        if (!this.levelAnalyser) return;
        this.levelAnalyser.getByteTimeDomainData(samples);
        let power = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          power += normalized * normalized;
        }
        onLevel(Math.min(100, Math.round(Math.sqrt(power / samples.length) * 260)));
        this.levelFrame = requestAnimationFrame(measure);
      };
      measure();
    } catch {
      onLevel(0);
    }
  }

  pause() {
    if (this.recorder?.state === "recording") this.recorder.pause();
  }

  resume() {
    if (this.recorder?.state === "paused") this.recorder.resume();
  }

  stop() {
    return new Promise((resolve, reject) => {
      if (!this.recorder || this.recorder.state === "inactive") {
        reject(new Error("There is no active microphone recording to stop."));
        return;
      }

      this.recorder.addEventListener("stop", () => {
        const blob = new Blob(this.chunks, { type: this.recorder.mimeType || "application/octet-stream" });
        this.releaseResources();
        resolve(blob);
      }, { once: true });
      this.recorder.addEventListener("error", (event) => {
        this.releaseResources();
        reject(event.error || new Error("The browser could not finish this recording."));
      }, { once: true });
      this.recorder.stop();
    });
  }

  async discard() {
    if (this.recorder && this.recorder.state !== "inactive") {
      await new Promise((resolve) => {
        this.recorder.addEventListener("stop", resolve, { once: true });
        this.recorder.stop();
      });
    }
    this.releaseResources();
  }

  releaseResources() {
    if (this.levelFrame !== null) cancelAnimationFrame(this.levelFrame);
    this.levelFrame = null;
    this.levelAnalyser = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.audioContext && this.audioContext.state !== "closed") this.audioContext.close().catch(() => {});
    this.audioContext = null;
    this.recorder = null;
  }
}
