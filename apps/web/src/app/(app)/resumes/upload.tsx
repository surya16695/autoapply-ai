"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Card } from "@/components/ui";

export function UploadResume() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; msg?: string; error?: boolean }>({ busy: false });

  async function upload(file: File) {
    setState({ busy: true, msg: `Uploading ${file.name}…` });
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch("/api/resumes", { method: "POST", body: fd });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setState({ busy: false, msg: body.error ?? "Upload failed", error: true });
    setState({ busy: false, msg: body.duplicate ? "You already uploaded this file." : "Uploaded. Parsing and ATS scoring take about 30 seconds." });
    router.refresh();
  }

  return (
    <Card
      className="flex flex-col items-center justify-center gap-2 border-dashed py-10 text-center"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) upload(f);
      }}
    >
      <Upload className="h-6 w-6 text-primary" aria-hidden />
      <p className="text-sm">Drag your resume here, or</p>
      <button type="button" disabled={state.busy} onClick={() => input.current?.click()} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        choose a file
      </button>
      <p className="text-xs text-muted-foreground">PDF or DOCX, up to 5 MB</p>
      <input ref={input} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" aria-label="Resume file"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <p role="status" aria-live="polite" className={`text-sm ${state.error ? "text-danger" : "text-muted-foreground"}`}>{state.msg}</p>
    </Card>
  );
}
