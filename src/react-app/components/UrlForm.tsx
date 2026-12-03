import { ArrowRight, Link2, Loader2 } from "lucide-react";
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
      className={`group flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm transition focus-within:border-zinc-400 focus-within:shadow-md ${large ? "sm:p-2" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) onSubmit(url.trim());
      }}
    >
      <Link2 className="ml-2.5 h-4 w-4 shrink-0 text-zinc-400" />
      <label htmlFor="url" className="sr-only">
        Landing page URL
      </label>
      <input
        id="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        placeholder="https://example.com/landing-page"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={busy}
        className={`min-w-0 flex-1 bg-transparent px-1 text-zinc-900 outline-none placeholder:text-zinc-400 disabled:text-zinc-400 ${large ? "py-2.5 text-base" : "py-2 text-sm"}`}
      />
      <button
        type="submit"
        disabled={busy || !url.trim()}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 font-medium text-white transition hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:bg-zinc-300 ${large ? "px-5 py-2.5 text-sm" : "px-4 py-2 text-sm"}`}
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
