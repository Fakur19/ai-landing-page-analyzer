import { ArrowRight, Loader2 } from "lucide-react";
import { useState } from "react";

export default function UrlForm({
  initialUrl,
  busy,
  onSubmit,
  large = false,
}: {
  initialUrl: string;
  busy: boolean;
  onSubmit: (url: string) => void;
  large?: boolean;
}) {
  const [url, setUrl] = useState(initialUrl);
  return (
    <form
      className={`flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-1.5 transition focus-within:border-signal/50 focus-within:bg-white/[0.05] focus-within:shadow-[0_0_0_4px_rgba(205,250,80,0.08)] ${large ? "sm:p-2" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) onSubmit(url.trim());
      }}
    >
      <span className="ml-2.5 shrink-0 select-none font-mono text-sm text-zinc-600">›</span>
      <label htmlFor="url" className="sr-only">
        Landing page URL
      </label>
      <input
        id="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        placeholder="paste a landing page URL"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={busy}
        className={`min-w-0 flex-1 bg-transparent px-1 font-mono text-zinc-100 outline-none placeholder:text-zinc-600 disabled:text-zinc-500 ${large ? "py-2.5 text-[15px]" : "py-2 text-sm"}`}
      />
      <button
        type="submit"
        disabled={busy || !url.trim()}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white font-medium text-black transition hover:bg-signal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500 ${large ? "px-5 py-2.5 text-sm" : "px-4 py-2 text-sm"}`}
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Analyzing
          </>
        ) : (
          <>
            Analyze
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
    </form>
  );
}
