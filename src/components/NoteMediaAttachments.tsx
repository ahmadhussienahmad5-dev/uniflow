"use client";

import React, { useEffect, useState } from "react";
import { Maximize2, Mic, Trash2, X } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { formatDurationSeconds } from "@/lib/media-utils";
import type { NoteAttachment } from "@/types/uniflow";

interface NoteMediaAttachmentsProps {
  attachments?: NoteAttachment[];
  onRemove?: (attachmentId: string) => void;
  compact?: boolean;
}

const signedUrlMemoryCache = new Map<
  string,
  { url: string; expiresAt: number }
>();

export function NoteMediaAttachments({
  attachments = [],
  onRemove,
  compact = false,
}: NoteMediaAttachmentsProps) {
  const { getNoteMediaUrl } = useUniFlow();
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function resolveAll() {
      const updates: Record<string, string> = {};
      await Promise.all(
        attachments.map(async (att) => {
          if (att.local_url) {
            updates[att.id] = att.local_url;
            return;
          }
          const now = Date.now();
          const cached = signedUrlMemoryCache.get(att.path);
          if (cached && cached.expiresAt > now) {
            updates[att.id] = cached.url;
            return;
          }
          const url = await getNoteMediaUrl(att);
          if (url) {
            signedUrlMemoryCache.set(att.path, {
              url,
              expiresAt: now + 45 * 60 * 1000,
            });
            updates[att.id] = url;
          }
        })
      );
      if (!cancelled) {
        setResolvedUrls(updates);
      }
    }
    if (attachments.length > 0) {
      void resolveAll();
    }
    return () => {
      cancelled = true;
    };
  }, [attachments, getNoteMediaUrl]);

  if (!attachments || attachments.length === 0) return null;

  const images = attachments.filter((a) => a.type === "image");
  const audios = attachments.filter((a) => a.type === "audio");

  return (
    <div className="space-y-3">
      {images.length > 0 && (
        <div
          className={
            compact
              ? "flex flex-wrap gap-2"
              : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"
          }
        >
          {images.map((img) => {
            const src = resolvedUrls[img.id] || img.local_url || "";
            return (
              <div
                key={img.id}
                className="group relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950"
              >
                {src ? (
                  <button
                    type="button"
                    onClick={() => setLightboxImage({ url: src, name: img.name })}
                    className="block w-full h-28 cursor-zoom-in relative"
                    title="معاينة بالحجم الكامل"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={img.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-black/60 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ) : (
                  <div className="flex h-28 items-center justify-center text-[11px] text-zinc-500">
                    جاري التحميل...
                  </div>
                )}

                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(img.id)}
                    aria-label={`حذف ${img.name}`}
                    className="absolute top-1.5 right-1.5 rounded-lg bg-rose-600/90 p-1 text-white hover:bg-rose-700 shadow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {audios.length > 0 && (
        <div className="space-y-2">
          {audios.map((audio) => {
            const src = resolvedUrls[audio.id] || audio.local_url || "";
            return (
              <div
                key={audio.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                    <Mic className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-200 max-w-[180px]">
                      {audio.name}
                    </div>
                    {typeof audio.duration === "number" && (
                      <div className="text-[11px] text-zinc-500">
                        المدة: {formatDurationSeconds(audio.duration)}
                      </div>
                    )}
                  </div>
                </div>

                {src ? (
                  <audio
                    controls
                    src={src}
                    preload="metadata"
                    className="h-9 flex-1 min-w-[200px]"
                  />
                ) : (
                  <span className="text-xs text-zinc-500 flex-1">
                    جاري تجهيز المشغّل الصوتي...
                  </span>
                )}

                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(audio.id)}
                    aria-label={`حذف ${audio.name}`}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="إغلاق المعاينة"
            className="absolute top-4 left-4 rounded-xl bg-zinc-900/90 border border-zinc-700 p-2 text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-h-[82vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
            <span className="text-xs text-zinc-300">{lightboxImage.name}</span>
          </div>
        </div>
      )}
    </div>
  );
}
