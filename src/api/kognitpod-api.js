// KognitPod API client: plain ES module, no dependencies. Works in any frontend (React, Vue, plain JS, PWA).
//
//   import { KognitPod } from "./kognitpod-api.js";
//   const api = new KognitPod({ baseUrl: "https://your-app.onrender.com" });
//   await api.login("a@b.com", "password123");
//   const lectures = await api.sessions.list();
//
// Every method returns parsed JSON (or null for 204) and throws ApiError on failure:
//   err.status (HTTP code), err.message (the server's plain-language reason), err.body (raw detail).

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

const TOKEN_KEY = "kognitpod_token";

function safeStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export class KognitPod {
  constructor({ baseUrl = "https://kognitpod.onrender.com", onUnauthorized } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.api = this.baseUrl + "/api/v1";
    this.onUnauthorized = onUnauthorized;
    this.token = safeStorage()?.getItem(TOKEN_KEY) || null;
    this._bind();
  }

  // ------------------------------------------------------------ core

  setToken(t) {
    this.token = t;
    const s = safeStorage();
    try {
      t ? s?.setItem(TOKEN_KEY, t) : s?.removeItem(TOKEN_KEY);
    } catch {
      /* private mode */
    }
  }

  get loggedIn() {
    return !!this.token;
  }

  isTokenPersisted() {
    const s = safeStorage();
    if (!s) throw new Error("Browser storage is unavailable.");
    return s.getItem(TOKEN_KEY) === (this.token || null);
  }

  async _req(method, path, { query, json, form, body, headers = {}, raw = false } = {}) {
    let url = this.api + path;

    if (query) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) q.set(k, String(v));
      }
      if ([...q].length) url += "?" + q;
    }

    const h = { ...headers };

    if (this.token) h.Authorization = "Bearer " + this.token;

    let payload = body;

    if (json !== undefined) {
      h["Content-Type"] = "application/json";
      payload = JSON.stringify(json);
    }

    if (form) payload = form;

    let res;

    try {
      res = await fetch(url, { method, headers: h, body: payload });
    } catch (e) {
      throw new ApiError(
        0,
        "Cannot reach the server. Check your internet connection and try again.",
        String(e)
      );
    }

    if (res.status === 401) {
      this.onUnauthorized?.({ method, path });
    }

    if (!res.ok) {
      let detail = null;

      try {
        detail = await res.json();
      } catch {
        /* not json */
      }

      const d = detail?.detail;

      const msg =
        typeof d === "string"
          ? d
          : Array.isArray(d)
            ? d.map((x) => x.msg).join("; ")
            : d?.message || `Request failed (${res.status})`;

      throw new ApiError(res.status, msg, detail);
    }

    if (res.status === 204) return null;
    if (raw) return res;

    const ct = res.headers.get("content-type") || "";

    return ct.includes("json") ? res.json() : res.text();
  }

  _bind() {
    const r = (m, p, o) => this._req(m, p, o);
    const enc = encodeURIComponent;

    // ---------------------------------------------------------- account

    this.register = async ({
      email,
      password,
      name = "",
      timezone,
      consent_recording = false,
    }) => {
      const tz = timezone === "Asia/Calcutta" ? "Asia/Kolkata" : timezone;
      const out = await r("POST", "/auth/register", {
        json: { email, password, name, timezone: tz, consent_recording },
      });

      this.setToken(out.access_token);
      return out.user;
    };

    this.login = async (email, password) => {
      const out = await r("POST", "/auth/login", {
        json: { email, password },
      });

      this.setToken(out.access_token);
      return out.user;
    };

    this.logout = () => this.setToken(null);

    this.me = () => r("GET", "/me");

    // fields: name, timezone, consent_recording, keep_audio, output_language
    this.updateMe = (fields) => r("PATCH", "/me", { json: fields });

    this.exportMyData = () => r("GET", "/me/export");

    this.deleteAccount = async (password) => {
      await r("DELETE", "/me", { json: { password } });
      this.setToken(null);
    };

    // ---------------------------------------------------------- pendant

    this.devices = {
      list: () => r("GET", "/devices"),

      pair: (name = "KognitPod") =>
        r("POST", "/devices", { json: { name } }),

      revoke: (id) => r("DELETE", `/devices/${enc(id)}`),
    };

    // ---------------------------------------------------------- lectures

    this.sessions = {
      list: (opts = {}) => r("GET", "/sessions", { query: opts }),

      get: (id) => r("GET", `/sessions/${enc(id)}`),

      note: (id) => r("GET", `/sessions/${enc(id)}/note`),

      transcript: (id) => r("GET", `/sessions/${enc(id)}/transcript`),

      audioBlob: async (id, rawAudioUrl) => {
        const path =
          rawAudioUrl && rawAudioUrl.startsWith("/api/v1")
            ? rawAudioUrl.slice("/api/v1".length)
            : `/sessions/${enc(id)}/audio`;
        const res = await r("GET", path, { raw: true });
        return res.blob();
      },

      markAudioSaved: (id, payload = {}) =>
        r("POST", `/sessions/${enc(id)}/audio-saved`, {
          json: {
            storage_kind: "indexeddb",
            mime: "audio/wav",
            ...payload,
          },
        }),

      create: ({
        source = "phone",
        mode = "offline",
        title = "",
        subject_id,
        language,
        started_at,
      } = {}) =>
        r("POST", "/sessions", {
          json: { source, mode, title, subject_id, language, started_at },
        }),

      uploadChunk: (id, seq, blob, { fmt, track = "teacher" } = {}) =>
        r("POST", `/sessions/${enc(id)}/chunks`, {
          query: { seq, fmt, track },
          body: blob,
          headers: { "Content-Type": "application/octet-stream" },
        }),

      uploadPhoto: (id, blob, kind, options = {}) => {
        const query = { kind };
        if (options.concept_block_id != null) {
          query.concept_block_id = options.concept_block_id;
        }
        if (options.captured_at != null) {
          query.captured_at = options.captured_at;
        }
        return r("POST", `/sessions/${enc(id)}/snapshots`, {
          query,
          body: blob,
          headers: { "Content-Type": blob.type || "image/jpeg" },
        });
      },

      mark: (id, offset_s, kind = "important", label = "") =>
        r("POST", `/sessions/${enc(id)}/marks`, {
          json: { offset_s, kind, label },
        }),

      finish: (id, expected_chunks) =>
        r("POST", `/sessions/${enc(id)}/finish`, {
          json: expected_chunks == null ? {} : { expected_chunks },
        }),

      reprocess: (id) =>
        r("POST", `/sessions/${enc(id)}/reprocess`),

      remove: (id) =>
        r("DELETE", `/sessions/${enc(id)}`),

      // Photo bytes need the login header.
      photoBlob: async (id, snapId) =>
        (
          await r(
            "GET",
            `/sessions/${enc(id)}/snapshots/${enc(snapId)}/image`,
            { raw: true }
          )
        ).blob(),

      share: (id, include_images = false) =>
        r("POST", `/sessions/${enc(id)}/share`, {
          json: { include_images },
        }),

      unshare: (id) =>
        r("DELETE", `/sessions/${enc(id)}/share`),

      cards: (id) =>
        r("GET", `/sessions/${enc(id)}/cards`),

      // Poll until the AI is done.
      waitUntilReady: async (
        id,
        { everyMs = 2000, timeoutMs = 5 * 60 * 1000, onUpdate } = {}
      ) => {
        const t0 = Date.now();

        for (;;) {
          const s = await r("GET", `/sessions/${enc(id)}`);

          onUpdate?.(s);

          if (s.status === "ready" || s.status === "failed") return s;

          if (Date.now() - t0 > timeoutMs) {
            throw new ApiError(
              0,
              "Processing is taking longer than usual. Check back in a minute.",
              s
            );
          }

          await new Promise((res) => setTimeout(res, everyMs));
        }
      },
    };

    // ---------------------------------------------------------- study

    this.cards = {
      list: (opts = {}) => r("GET", "/cards", { query: opts }),

      stats: () => r("GET", "/cards/stats"),

      create: (c) => r("POST", "/cards", { json: c }),

      update: (id, c) =>
        r("PATCH", `/cards/${enc(id)}`, { json: c }),

      review: (id, rating) =>
        r("POST", `/cards/${enc(id)}/review`, { json: { rating } }),

      remove: (id) =>
        r("DELETE", `/cards/${enc(id)}`),
    };

    this.tasks = {
      list: (opts = {}) => r("GET", "/tasks", { query: opts }),

      create: (t) => r("POST", "/tasks", { json: t }),

      update: (id, t) =>
        r("PATCH", `/tasks/${enc(id)}`, { json: t }),

      remove: (id) =>
        r("DELETE", `/tasks/${enc(id)}`),
    };

    this.subjects = {
      list: () => r("GET", "/subjects"),

      create: (s) => r("POST", "/subjects", { json: s }),

      update: (id, s) =>
        r("PATCH", `/subjects/${enc(id)}`, { json: s }),

      remove: (id) =>
        r("DELETE", `/subjects/${enc(id)}`),

      guide: (id, refresh = false) =>
        r("GET", `/subjects/${enc(id)}/guide`, {
          query: { refresh },
        }),
    };

    this.timetable = {
      list: () => r("GET", "/timetable"),

      next: () => r("GET", "/timetable/next"),

      addSlot: (slot) =>
        r("POST", "/timetable/slots", { json: slot }),

      updateSlot: (id, fields) =>
        r("PATCH", `/timetable/slots/${enc(id)}`, {
          json: fields,
        }),

      removeSlot: (id) =>
        r("DELETE", `/timetable/slots/${enc(id)}`),

      importIcs: (file) => {
        const f = new FormData();
        f.append("file", file);

        return r("POST", "/timetable/import-ics", { form: f });
      },

      importImage: (file, { commit = false, replace = false } = {}) => {
        const f = new FormData();
        f.append("file", file);

        return r("POST", "/timetable/import-image", {
          form: f,
          query: { commit, replace },
        });
      },
    };

    this.brief = (subject_id, refresh = false) =>
      r("GET", "/brief", { query: { subject_id, refresh } });

    this.briefNext = (refresh = false) =>
      r("GET", "/brief/next", { query: { refresh } });

    this.digest = (date, refresh = false) =>
      r("GET", "/digest", { query: { date, refresh } });

    this.search = (q, subject_id, limit) =>
      r("GET", "/search", { query: { q, subject_id, limit } });

    this.ask = (question, subject_id) =>
      r("POST", "/ask", { json: { question, subject_id } });

    this.insights = () => r("GET", "/insights");

    this.calendarInfo = () => r("GET", "/calendar/info");

    // ---------------------------------------------------------- study plan

    this.studyPlan = {
      settings: () => r("GET", "/study-plan/settings"),

      saveSettings: (s) =>
        r("PUT", "/study-plan/settings", { json: s }),

      needs: () => r("GET", "/study-plan/needs"),

      list: (from, to) =>
        r("GET", "/study-plan", { query: { from, to } }),

      generate: (days = 7) =>
        r("POST", "/study-plan/generate", {
          json: { days },
        }),

      addBlock: (b) =>
        r("POST", "/study-plan/blocks", { json: b }),

      updateBlock: (id, b) =>
        r("PATCH", `/study-plan/blocks/${enc(id)}`, {
          json: b,
        }),

      removeBlock: (id) =>
        r("DELETE", `/study-plan/blocks/${enc(id)}`),
    };

    // ---------------------------------------------------------- test reviews

    this.testReviews = {
      list: () => r("GET", "/test-reviews"),

      get: (id) =>
        r("GET", `/test-reviews/${enc(id)}`),

      create: ({
        photos = [],
        typed_text = "",
        answer_key = "",
        subject_id,
        title = "",
      } = {}) => {
        const f = new FormData();

        photos.forEach((p) => f.append("files", p));
        f.append("typed_text", typed_text);
        f.append("answer_key", answer_key);
        f.append("title", title);

        if (subject_id) f.append("subject_id", subject_id);

        return r("POST", "/test-reviews", { form: f });
      },

      reprocess: (id) =>
        r("POST", `/test-reviews/${enc(id)}/reprocess`),

      remove: (id) =>
        r("DELETE", `/test-reviews/${enc(id)}`),

      waitUntilReady: async (
        id,
        { everyMs = 2000, timeoutMs = 3 * 60 * 1000 } = {}
      ) => {
        const t0 = Date.now();

        for (;;) {
          const t = await r("GET", `/test-reviews/${enc(id)}`);

          if (t.status === "ready" || t.status === "failed") return t;

          if (Date.now() - t0 > timeoutMs) {
            throw new ApiError(
              0,
              "Still processing. Check back in a minute.",
              t
            );
          }

          await new Promise((res) => setTimeout(res, everyMs));
        }
      },
    };

    // ---------------------------------------------------------- sharing

    this.shareViewUrl = (token) =>
      `${this.api}/shared/${enc(token)}/view`;

    this.health = () =>
      fetch(this.baseUrl + "/health").then((x) => x.json());
  }

  // ------------------------------------------------------------ phone / laptop recording

  // Records the microphone in 30-second standalone pieces.
  async startRecording({
    subject_id,
    title = "",
    mode = window.KognitPodMode?.get() || "offline",
    segmentMs = 30000,
    onChunk,
    onError,
  } = {}) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });

    let session;

    try {
      session = await this.sessions.create({
        source: "phone",
        mode,
        title,
        subject_id,
      });
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }

    const mime =
      [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ].find((m) =>
        globalThis.MediaRecorder?.isTypeSupported?.(m)
      ) || "";

    const fmt = mime.includes("mp4") ? "m4a" : "webm";

    const t0 = Date.now();

    let seq = 0;
    let stopped = false;
    let current = null;
    let timer = null;

    const pending = [];

    const uploadWithRetry = async (n, blob, retries = 3) => {
      let lastErr;

      for (let attempt = 1; attempt <= retries; attempt++) {
        try {
          await this.sessions.uploadChunk(
            session.id,
            n,
            blob,
            { fmt }
          );

          onChunk?.(n);
          return;
        } catch (e) {
          lastErr = e;

          if (attempt < retries) {
            await new Promise((res) =>
              setTimeout(res, 1000 * attempt)
            );
          }
        }
      }

      onError?.(lastErr);
    };

    const startSegment = () => {
      const rec = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : undefined
      );

      const parts = [];

      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };

      rec.onstop = () => {
        const blob = new Blob(parts, {
          type: rec.mimeType || mime,
        });

        if (blob.size) {
          const n = seq++;
          pending.push(uploadWithRetry(n, blob));
        }

        if (!stopped) startSegment();
      };

      rec.onerror = (e) => {
        onError?.(e.error || e);
      };

      rec.start();

      current = rec;

      timer = setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, segmentMs);
    };

    try {
      startSegment();
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }

    return {
      session,

      mark: (kind = "important", label = "") =>
        this.sessions
          .mark(
            session.id,
            (Date.now() - t0) / 1000,
            kind,
            label
          )
          .catch((e) => onError?.(e)),

      stop: async () => {
        stopped = true;
        clearTimeout(timer);

        try {
          if (current && current.state !== "inactive") {
            await new Promise((res) => {
              const prev = current.onstop;

              const fallback = setTimeout(res, 3000);

              current.onstop = (e) => {
                clearTimeout(fallback);

                try {
                  prev?.(e);
                } finally {
                  res();
                }
              };

              current.stop();
            });
          }
        } finally {
          stream.getTracks().forEach((t) => t.stop());
        }

        await Promise.allSettled(pending);

        return this.sessions.finish(session.id, seq);
      },
    };
  }
}

export default KognitPod;