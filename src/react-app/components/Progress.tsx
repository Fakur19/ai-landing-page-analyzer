export default function Progress({ messages }: { messages: string[] }) {
  const list = messages.length ? messages : ["Starting…"];
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex items-center gap-3">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
        <span className="font-medium">{list[list.length - 1]}</span>
      </div>
      {list.length > 1 && (
        <ul className="mt-4 space-y-1 pl-8 text-sm text-slate-500">
          {list.slice(0, -1).map((m, i) => (
            <li key={i}>✓ {m}</li>
          ))}
        </ul>
      )}
      <p className="mt-4 pl-8 text-xs text-slate-400">This usually takes 30–90 seconds.</p>
    </div>
  );
}
