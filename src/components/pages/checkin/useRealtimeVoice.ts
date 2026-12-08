import { useCallback, useEffect, useRef, useState } from "react";

export type RealtimeVoiceStatus = "idle" | "connecting" | "live" | "error";

export type RealtimeTurn = {
  role: "user" | "assistant";
  text: string;
};

export function supportsRealtimeWebRtc(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof RTCPeerConnection !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

/**
 * Lightweight browser WebRTC hook for OpenAI Realtime API voice sessions.
 *
 * 1. Requests a short-lived ephemeral client secret from our Spark backend
 *    (`POST /api/public/checkin/:code/realtime-token` or
 *    `/api/public/training/:code/realtime-token`) — never holds an API key.
 * 2. Negotiates a WebRTC audio peer connection + `oai-events` data channel
 *    directly with `https://api.openai.com/v1/realtime/calls`.
 * 3. Streams live transcript turns so Check-In can apply the debrief straight
 *    to the recap form and Training Hub can show live Pitch Coach captions.
 */
export function useRealtimeVoice() {
  const [status, setStatus] = useState<RealtimeVoiceStatus>("idle");
  const [turns, setTurns] = useState<RealtimeTurn[]>([]);
  const [error, setError] = useState<string>("");

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const turnsRef = useRef<RealtimeTurn[]>([]);

  const cleanup = useCallback(() => {
    try {
      dcRef.current?.close();
    } catch {
      /* already closed */
    }
    dcRef.current = null;
    try {
      pcRef.current?.close();
    } catch {
      /* already closed */
    }
    pcRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioRef.current) {
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const appendTurn = useCallback((role: "user" | "assistant", raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const next = [...turnsRef.current, { role, text }];
    turnsRef.current = next;
    setTurns(next);
  }, []);

  const stop = useCallback((): string => {
    cleanup();
    setStatus("idle");
    return turnsRef.current
      .filter((t) => t.role === "user")
      .map((t) => t.text)
      .join(" ")
      .trim();
  }, [cleanup]);

  const start = useCallback(
    async (
      tokenUrl: string,
      payload: Record<string, unknown>,
      opts?: { greetingPrompt?: string },
    ): Promise<boolean> => {
      if (!supportsRealtimeWebRtc()) {
        setError("Live voice requires a modern browser with microphone access.");
        setStatus("error");
        return false;
      }
      cleanup();
      turnsRef.current = [];
      setTurns([]);
      setError("");
      setStatus("connecting");

      try {
        const tokRes = await fetch(tokenUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const tokJson = (await tokRes.json().catch(() => ({}))) as {
          available?: boolean;
          clientSecret?: string;
          model?: string;
          message?: string;
        };
        if (!tokRes.ok || !tokJson.available || !tokJson.clientSecret) {
          setError(tokJson.message || "Live voice is unavailable right now.");
          setStatus("error");
          return false;
        }

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const pc = new RTCPeerConnection();
        pcRef.current = pc;

        const remoteAudio = document.createElement("audio");
        remoteAudio.autoplay = true;
        audioRef.current = remoteAudio;
        pc.ontrack = (ev) => {
          remoteAudio.srcObject = ev.streams[0] ?? null;
        };

        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) {
          pc.addTrack(audioTrack, stream);
        }

        const dc = pc.createDataChannel("oai-events");
        dcRef.current = dc;
        dc.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type?: string;
              transcript?: string;
            };
            if (
              msg.type === "conversation.item.input_audio_transcription.completed" &&
              typeof msg.transcript === "string"
            ) {
              appendTurn("user", msg.transcript);
            } else if (
              (msg.type === "response.output_audio_transcript.done" ||
                msg.type === "response.audio_transcript.done") &&
              typeof msg.transcript === "string"
            ) {
              appendTurn("assistant", msg.transcript);
            }
          } catch {
            /* ignore non-JSON frame */
          }
        };
        dc.onopen = () => {
          if (opts?.greetingPrompt) {
            try {
              dc.send(
                JSON.stringify({
                  type: "response.create",
                  response: { instructions: opts.greetingPrompt },
                }),
              );
            } catch {
              /* ignore */
            }
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const sdpRes = await fetch("https://api.openai.com/v1/realtime/calls", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokJson.clientSecret}`,
            "Content-Type": "application/sdp",
          },
          body: offer.sdp ?? "",
        });
        if (!sdpRes.ok) {
          cleanup();
          setError("Could not connect to live voice session. Use Record or Type instead.");
          setStatus("error");
          return false;
        }
        const answerSdp = await sdpRes.text();
        await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
        setStatus("live");
        return true;
      } catch (err) {
        cleanup();
        setError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Microphone permission was denied. Allow mic access or use typing."
            : "Could not start live voice session. Try again or use Record.",
        );
        setStatus("error");
        return false;
      }
    },
    [appendTurn, cleanup],
  );

  return {
    status,
    turns,
    error,
    supported: supportsRealtimeWebRtc(),
    start,
    stop,
  };
}
