"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { CloudUpload, Xmark } from "iconoir-react";
import { Button } from "@/components/atoms/Button";

type UploadDocumentModalProps = {
  onClose: () => void;
  onUpload: (file: File) => void;
};

const MAX_BYTES = 45 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const ALLOWED_EXT = [".pdf", ".docx", ".txt"];
const ALLOWED_TYPE = new Set([
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

function fileError(file: File): string | null {
  if (file.size > MAX_BYTES) return "File must be 45 MB or smaller.";
  if (file.type.startsWith("image/")) return "Images are not supported.";
  const name = file.name.toLowerCase();
  const allowedExt = ALLOWED_EXT.some((ext) => name.endsWith(ext));
  if (!allowedExt && !ALLOWED_TYPE.has(file.type)) {
    return "Supported format is text, PDF, and DOCX.";
  }
  return null;
}

export default function UploadDocumentModal({ onClose, onUpload }: UploadDocumentModalProps) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dragCount = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose]);

  const takeFile = (file: File | undefined) => {
    if (!file) return;
    const message = fileError(file);
    if (message) {
      setError(message);
      return;
    }
    setError(null);
    onUpload(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCount.current = 0;
    setDragging(false);
    takeFile(event.dataTransfer.files[0]);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button type="button" aria-label="Dismiss" className="absolute inset-0 bg-ink/25" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[680px] overflow-hidden rounded-[14px] bg-surface shadow-overlay outline-none"
      >
        <div className="flex items-center justify-between px-5 py-3.5">
          <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
            Upload document
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-[8px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
          >
            <Xmark width={16} height={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="grid gap-6 px-5 pb-8 sm:grid-cols-[1.15fr_1fr] sm:items-center">
          <div
            onClick={() => inputRef.current?.click()}
            onDragEnter={(event) => {
              event.preventDefault();
              dragCount.current += 1;
              setDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              event.preventDefault();
              dragCount.current -= 1;
              if (dragCount.current <= 0) {
                dragCount.current = 0;
                setDragging(false);
              }
            }}
            onDrop={onDrop}
            className={`flex min-h-[176px] cursor-pointer flex-col items-center justify-center rounded-[10px] border px-4 py-8 transition-colors duration-100 ${
              dragging ? "border-line-strong bg-hover" : "border-line bg-page"
            }`}
          >
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              aria-label="Select a file"
              onChange={(event) => {
                takeFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="primary"
              size="md"
              aria-controls={inputId}
              onClick={(event) => {
                event.stopPropagation();
                inputRef.current?.click();
              }}
            >
              <CloudUpload width={14} height={14} strokeWidth={2} aria-hidden />
              Select a file
            </Button>
            <p className="mt-3 text-[13px] text-ink-3">or drag and drop it here</p>
            {error ? <p className="mt-2 text-center text-[12.5px] text-red">{error}</p> : null}
          </div>

          <ul className="list-disc space-y-2 pl-4 text-[13px] leading-relaxed text-ink-2">
            <li>Provide a file and we’ll fetch all the text data inside.</li>
            <li>Supported format is text PDF and DOCX up to 45 MB size.</li>
            <li>Images and multiple text columns are not supported.</li>
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
