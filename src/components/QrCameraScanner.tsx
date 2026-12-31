"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { AlertCircle, Camera, KeyRound, RefreshCw } from "lucide-react";

interface QrCameraScannerProps {
  active: boolean;
  onScan: (decodedText: string) => void;
  onSwitchToCode: () => void;
}

export function QrCameraScanner({
  active,
  onScan,
  onSwitchToCode,
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scannedLockRef = useRef<boolean>(false);

  const [cameraState, setCameraState] = useState<
    "starting" | "ready" | "error"
  >("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    let rafId = 0;
    let lastScanAt = 0;
    scannedLockRef.current = false;

    const stopStream = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        if (!cancelled) {
          setCameraState("error");
          setCameraError(
            "الكاميرا غير متاحة في هذا المتصفح أو يتطلب الوصول اتصال HTTPS. استخدم خيار «الرمز الرقمي (6 أرقام)» كبديل فوري."
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute("playsinline", "true");
          await video.play();
          setCameraState("ready");

          const tick = (now: number) => {
            if (cancelled || scannedLockRef.current) return;
            if (
              now - lastScanAt >= 130 &&
              video.readyState === video.HAVE_ENOUGH_DATA
            ) {
              lastScanAt = now;
              const canvas = canvasRef.current;
              if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext("2d", {
                  willReadFrequently: true,
                });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const imageData = ctx.getImageData(
                    0,
                    0,
                    canvas.width,
                    canvas.height
                  );
                  const decoded = jsQR(
                    imageData.data,
                    imageData.width,
                    imageData.height,
                    { inversionAttempts: "dontInvert" }
                  );
                  if (decoded?.data) {
                    scannedLockRef.current = true;
                    stopStream();
                    onScan(decoded.data);
                    return;
                  }
                }
              }
            }
            rafId = requestAnimationFrame(tick);
          };

          rafId = requestAnimationFrame(tick);
        }
      } catch (err) {
        if (cancelled) return;
        const e = err as { name?: string };
        setCameraState("error");
        if (
          e?.name === "NotAllowedError" ||
          e?.name === "PermissionDeniedError"
        ) {
          setCameraError(
            "تم رفض إذن الكاميرا. يرجى السماح لتطبيق UniFlow بالوصول إلى الكاميرا من إعدادات المتصفح أو الهاتف، أو استخدم الرمز الرقمي (6 أرقام)."
          );
        } else if (e?.name === "NotFoundError") {
          setCameraError(
            "لم يتم العثور على كاميرا في هذا الجهاز. يمكنك تسجيل الحضور عبر الرمز الرقمي (6 أرقام)."
          );
        } else {
          setCameraError(
            "تعذر تشغيل الكاميرا حالياً (قد تكون مستخدمة بتطبيق آخر). حاول مجدداً أو استخدم الرمز الرقمي."
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [active, onScan, retryCounter]);

  if (cameraState === "error") {
    return (
      <div className="p-5 rounded-2xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-center space-y-3">
        <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
          <AlertCircle className="w-5 h-5" />
        </div>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
          {cameraError}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCameraState("starting");
              setCameraError(null);
              setRetryCounter((c) => c + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-bold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToCode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120] text-xs font-bold"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>استخدام الرمز الرقمي (6 أرقام)</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-[#1E40AF]/40">
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full h-full object-cover"
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* إطار التوجيه البصري لمسح QR */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-52 h-52 rounded-2xl border-2 border-[#3B82F6] shadow-[0_0_0_9999px_rgba(11,17,32,0.45)] relative">
            <span className="absolute -top-0.5 -start-0.5 w-6 h-6 border-t-4 border-s-4 border-[#F59E0B] rounded-tl-xl" />
            <span className="absolute -top-0.5 -end-0.5 w-6 h-6 border-t-4 border-e-4 border-[#F59E0B] rounded-tr-xl" />
            <span className="absolute -bottom-0.5 -start-0.5 w-6 h-6 border-b-4 border-s-4 border-[#F59E0B] rounded-bl-xl" />
            <span className="absolute -bottom-0.5 -end-0.5 w-6 h-6 border-b-4 border-e-4 border-[#F59E0B] rounded-br-xl" />
          </div>
        </div>

        {cameraState === "starting" && (
          <div className="absolute inset-0 bg-[#0B1120]/85 flex flex-col items-center justify-center gap-2 text-white text-xs">
            <Camera className="w-6 h-6 animate-pulse text-[#3B82F6]" />
            <span>جارٍ فتح الكاميرا وطلب الإذن...</span>
          </div>
        )}
      </div>

      <p className="text-[11px] text-center text-[#475569] dark:text-[#94A3B8]">
        وجّه الكاميرا مباشرة نحو رمز QR المعروض على شاشة القاعة ليتم التسجيل تلقائياً
      </p>
    </div>
  );
}
