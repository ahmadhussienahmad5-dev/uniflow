"use client";

import React, { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import { copyTextToClipboard } from "@/lib/gemini-connect";

function CopyableCodeBlock({ children }: { children: React.ReactNode }) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const codeText = preRef.current?.innerText ?? "";
    if (!codeText.trim()) return;
    const ok = await copyTextToClipboard(codeText);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="relative group my-3" dir="ltr">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="نسخ الكود"
        className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-emerald-300">تم النسخ</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            <span>نسخ</span>
          </>
        )}
      </button>
      <pre
        ref={preRef}
        className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 pt-10 text-xs leading-relaxed text-zinc-100"
      >
        {children}
      </pre>
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  if (!content.trim()) {
    return (
      <p className="text-sm text-zinc-500 italic">لا يوجد محتوى نصي لعرضه.</p>
    );
  }

  return (
    <div className="uniflow-prose text-zinc-800 dark:text-zinc-200 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, rehypeHighlight]}
        components={{
          pre: ({ children }) => <CopyableCodeBlock>{children}</CopyableCodeBlock>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
