import type { PeerView } from "@/lib/tailscale";
import { pathKindLabel } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

const TONES = [
  "from-teal-500/25 to-teal-600/10 text-teal-800 dark:text-teal-200",
  "from-sky-500/25 to-sky-600/10 text-sky-800 dark:text-sky-200",
  "from-violet-500/25 to-violet-600/10 text-violet-800 dark:text-violet-200",
  "from-amber-500/25 to-amber-600/10 text-amber-900 dark:text-amber-200",
  "from-rose-500/25 to-rose-600/10 text-rose-800 dark:text-rose-200",
  "from-indigo-500/25 to-indigo-600/10 text-indigo-800 dark:text-indigo-200",
];

function toneFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

function initial(name: string) {
  const t = name.trim();
  return t ? t[0]!.toUpperCase() : "?";
}

export function PeerDeviceGrid({
  peers,
  selected,
  onSelect,
  emptyHint = "暂无在线设备。请确认对方已上线且组网服务在运行。",
  actionHint,
}: {
  peers: PeerView[];
  selected?: string;
  onSelect: (peer: PeerView) => void;
  emptyHint?: string;
  actionHint?: string;
}) {
  const online = peers
    .filter((p) => p.online)
    .slice()
    .sort((a, b) =>
      (a.hostname || a.dnsName).localeCompare(b.hostname || b.dnsName, "zh"),
    );

  if (!online.length) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">
        {emptyHint}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {actionHint ? (
        <p className="text-xs text-muted-foreground">{actionHint}</p>
      ) : null}
      <div className="grid gap-2 @sm/files:grid-cols-2 @2xl/files:grid-cols-3">
        {online.map((p) => {
          const name = p.hostname || p.dnsName || p.id;
          const active = selected === p.hostname || selected === p.dnsName;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p)}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-3 text-left transition-all motion-safe:active:scale-[0.98]",
                active
                  ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                  : "border-border/80 bg-card hover:border-primary/40 hover:bg-muted/40",
              )}
            >
              <span
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-base font-semibold",
                  toneFor(name),
                )}
              >
                {initial(name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{name}</span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {p.os || "设备"} · {pathKindLabel(p.pathKind)}
                  {p.ips[0] ? ` · ${p.ips[0]}` : ""}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
