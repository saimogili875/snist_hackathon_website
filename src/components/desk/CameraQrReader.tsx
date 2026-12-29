"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { CameraOff } from "lucide-react";
import { extractQrTokenFromScan } from "@/modules/checkin/scan-format";

interface CameraQrReaderProps {
  onScan: (token: string) => void;
  onClose: () => void;
  onError?: (message: string) => void;
}

/**
 * Client-side camera QR reader using getUserMedia + jsQR (works across Chrome,
 * Firefox, and iOS Safari with strict CSP — no WASM or external CDN scripts).
 */
export function CameraQrReader({ onScan, onClose, onError }: CameraQrReaderProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastIgnoredRef = useRef<{ value: string; at: number } | null>(null);
  const [status, setStatus] = useState("Starting camera...");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    function stopTracks() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
    }

    function fail(msg: string) {
      if (!active) return;
      setError(msg);
      setStatus("Camera unavailable");
      onError?.(msg);
      stopTracks();
    }

    async function start() {
      if (typeof window === "undefined") return;
      if (!navigator.mediaDevices?.getUserMedia) {
        fail("Camera scanning is not supported in this browser. Use manual entry below.");
        return;
      }
      if (!window.isSecureContext && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
        fail("Camera access requires HTTPS. Open this desk page over HTTPS or use manual entry below.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          fail("Camera permission denied. Allow camera access or use manual entry below.");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          fail("No camera found on this device. Use manual entry below.");
        } else {
          fail("Could not start camera. Use manual entry below.");
        }
        return;
      }

      if (!active) {
        stopTracks();
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stopTracks();
        return;
      }

      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        fail("Could not play camera preview. Use manual entry below.");
        return;
      }

      if (!active) {
        stopTracks();
        return;
      }

      setStatus("Point camera at a NavaSrushti'27 QR code");

      const scanFrame = () => {
        if (!active) return;
        const v = videoRef.current;
        const canvas = canvasRef.current;
        if (v && canvas && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "attemptBoth",
            });
            if (decoded?.data) {
              const token = extractQrTokenFromScan(decoded.data);
              if (token) {
                active = false;
                stopTracks();
                onScan(token);
                return;
              }
              const now = Date.now();
              const prev = lastIgnoredRef.current;
              if (!prev || prev.value !== decoded.data || now - prev.at > 3000) {
                lastIgnoredRef.current = { value: decoded.data, at: now };
                setStatus("Ignoring unrecognized QR — scan a NavaSrushti'27 ns27 token.");
              }
            }
          }
        }
        rafId = requestAnimationFrame(scanFrame);
      };

      rafId = requestAnimationFrame(scanFrame);
    }

    void start();

    return () => {
      active = false;
      stopTracks();
    };
  }, [onScan, onError]);

  return (
    <div className="space-y-3 rounded-sm border border-[var(--border-gold)] bg-black p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={error ? "text-[var(--maroon-text)]" : "text-[var(--teal-text)]"}>
          {error ?? status}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-sm border border-[var(--border-default)] px-2.5 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
        >
          <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
          Stop Camera
        </button>
      </div>

      {!error && (
        <div className="relative overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[#0a0a0a]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            aria-label="Live camera feed for QR scanning"
            className="aspect-video w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="h-44 w-44 rounded-sm border-2 border-[var(--gold)]/80" />
          </div>
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

