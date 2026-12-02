import { useState } from "react";

export default function UrlForm({
  initialUrl,
  busy,
  onSubmit,
}: {
  initialUrl: string;
  busy: boolean;
  onSubmit: (url: string) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) onSubmit(url.trim());
      }}
    >
      <label htmlFor="url" className="sr-only">
        Landing page URL
      </label>
      <input
        id="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        placeholder="https://example.com/landing-page"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={busy}
        className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base shadow-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-100"
      />
      <button
        type="submit"
        disabled={busy || !url.trim()}
        className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-indigo-300"
      >
        {busy ? "Analyzing…" : "Analyze page"}
      </button>
    </form>
  );
}
