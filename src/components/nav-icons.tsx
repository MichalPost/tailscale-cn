import type { ReactNode } from "react";
import type { PageId } from "@/lib/pages";
import { cn } from "@/lib/utils";

/** Custom filled nav glyphs — not stock outline icon sets. */
function Glyph({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={cn("size-4", className)}
    >
      {children}
    </svg>
  );
}

const ICONS: Record<
  PageId,
  { tone: string; node: (active: boolean) => ReactNode }
> = {
  overview: {
    tone: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12 3.2 20 7.4v9.2L12 20.8 4 16.6V7.4L12 3.2Zm0 2.3L6.2 8.4v7.2L12 18.5l5.8-2.9V8.4L12 5.5Zm0 3.2a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.6Z"
        />
      </Glyph>
    ),
  },
  devices: {
    tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H13v2h2.5a.75.75 0 0 1 0 1.5h-7a.75.75 0 0 1 0-1.5H11v-2H5.5A1.5 1.5 0 0 1 4 14.5v-9Zm1.5-.2a.2.2 0 0 0-.2.2v9c0 .11.09.2.2.2h13a.2.2 0 0 0 .2-.2v-9a.2.2 0 0 0-.2-.2h-13Z"
        />
      </Glyph>
    ),
  },
  exit: {
    tone: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Zm0 1.5a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm.75 3.25v4.19l2.78 2.78a.75.75 0 1 1-1.06 1.06l-3-3A.75.75 0 0 1 11.25 11V7.25a.75.75 0 0 1 1.5 0Z"
        />
      </Glyph>
    ),
  },
  network: {
    tone: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12 3a3 3 0 0 1 1 5.83V11h3.5A2.5 2.5 0 0 1 19 13.5V15a3 3 0 1 1-1.5 0v-1.5a1 1 0 0 0-1-1H12v2.17a3 3 0 1 1-1.5 0V13H7.5a1 1 0 0 0-1 1V15a3 3 0 1 1-1.5 0v-1.5A2.5 2.5 0 0 1 7.5 11H11V8.83A3 3 0 0 1 12 3Z"
        />
      </Glyph>
    ),
  },
  prefs: {
    tone: "bg-slate-500/15 text-slate-700 dark:text-slate-200",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M10.2 3.5h3.6l.4 2.1a6.8 6.8 0 0 1 1.6.9l2-1 1.8 3.1-1.6 1.5c.1.4.2.8.2 1.2s-.1.8-.2 1.2l1.6 1.5-1.8 3.1-2-1a6.8 6.8 0 0 1-1.6.9l-.4 2.1h-3.6l-.4-2.1a6.8 6.8 0 0 1-1.6-.9l-2 1-1.8-3.1 1.6-1.5A6.2 6.2 0 0 1 5.5 12c0-.4.1-.8.2-1.2L4.1 9.3l1.8-3.1 2 1a6.8 6.8 0 0 1 1.6-.9l.4-2.1ZM12 9.2A2.8 2.8 0 1 0 12 14.8 2.8 2.8 0 0 0 12 9.2Z"
        />
      </Glyph>
    ),
  },
  files: {
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M5 4.5A1.5 1.5 0 0 1 6.5 3h5l2 2H18.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-13Zm1.5-.2a.2.2 0 0 0-.2.2v13c0 .11.09.2.2.2h13a.2.2 0 0 0 .2-.2v-11a.2.2 0 0 0-.2-.2h-5.3L11 4.3H6.5Z"
        />
        <path
          fill="currentColor"
          d="M12 9.25a.75.75 0 0 1 .75.75v3.19l1.22-1.22a.75.75 0 1 1 1.06 1.06l-2.5 2.5a.75.75 0 0 1-1.06 0l-2.5-2.5a.75.75 0 0 1 1.06-1.06l1.22 1.22V10a.75.75 0 0 1 .75-.75Z"
        />
      </Glyph>
    ),
  },
  drive: {
    tone: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M4 7.5A2.5 2.5 0 0 1 6.5 5h5.3l1.8 1.8H17.5A2.5 2.5 0 0 1 20 9.3v7.2A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Zm2.5-.7a.7.7 0 0 0-.7.7v9c0 .39.31.7.7.7h11a.7.7 0 0 0 .7-.7V9.3a.7.7 0 0 0-.7-.7h-4.1L11.5 6.8H6.5Z"
        />
        <path fill="currentColor" d="M8 13.5h8v1.5H8v-1.5Zm0-3h5v1.5H8V10.5Z" />
      </Glyph>
    ),
  },
  serve: {
    tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5v3A1.5 1.5 0 0 1 17.5 10h-11A1.5 1.5 0 0 1 5 8.5v-3Zm1.5-.2a.2.2 0 0 0-.2.2v3c0 .11.09.2.2.2h11a.2.2 0 0 0 .2-.2v-3a.2.2 0 0 0-.2-.2h-11ZM5 12.5A1.5 1.5 0 0 1 6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 15.5v-3Zm1.5-.2a.2.2 0 0 0-.2.2v3c0 .11.09.2.2.2h11a.2.2 0 0 0 .2-.2v-3a.2.2 0 0 0-.2-.2h-11ZM7.25 6.75h1.5v1h-1.5v-1Zm0 7h1.5v1h-1.5v-1ZM10.5 19h3v1.25h-3V19Z"
        />
      </Glyph>
    ),
  },
  tools: {
    tone: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12.9 3.4a.9.9 0 0 1 1.27.2l1.3 1.9 2.2-.3a.9.9 0 0 1 .98.98l-.3 2.2 1.9 1.3a.9.9 0 0 1 .2 1.27l-1.3 1.9.3 2.2a.9.9 0 0 1-.98.98l-2.2-.3-1.3 1.9a.9.9 0 0 1-1.27.2l-1.9-1.3-2.2.3a.9.9 0 0 1-.98-.98l.3-2.2-1.9-1.3a.9.9 0 0 1-.2-1.27l1.3-1.9-.3-2.2a.9.9 0 0 1 .98-.98l2.2.3 1.3-1.9Zm-.4 4.35a4.25 4.25 0 1 0 0 8.5 4.25 4.25 0 0 0 0-8.5Z"
        />
      </Glyph>
    ),
  },
  profiles: {
    tone: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M9 4.75a3.25 3.25 0 1 1 0 6.5 3.25 3.25 0 0 1 0-6.5Zm7.25 1a2.75 2.75 0 1 1 0 5.5 2.75 2.75 0 0 1 0-5.5ZM3.75 17.2c0-2.4 2.2-4.2 5.25-4.2s5.25 1.8 5.25 4.2v1.05H3.75V17.2Zm10.2-.35c.4-1.55 1.85-2.85 4.05-2.85 2.05 0 3.5 1.1 3.75 2.85v1.4h-7.8v-1.4Z"
        />
      </Glyph>
    ),
  },
  cloud: {
    tone: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12.5 5.5a5 5 0 0 1 4.85 3.78A4.25 4.25 0 0 1 17.5 17.5h-10a4.5 4.5 0 0 1-.7-8.95A5 5 0 0 1 12.5 5.5Z"
        />
      </Glyph>
    ),
  },
  account: {
    tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12 3.75a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM5.5 18.4c0-2.7 2.7-4.65 6.5-4.65s6.5 1.95 6.5 4.65V20H5.5v-1.6Z"
        />
      </Glyph>
    ),
  },
  about: {
    tone: "bg-lime-500/15 text-lime-800 dark:text-lime-300",
    node: () => (
      <Glyph>
        <path
          fill="currentColor"
          d="M12 2.75a9.25 9.25 0 1 1 0 18.5 9.25 9.25 0 0 1 0-18.5ZM11.25 10.5h1.5v6h-1.5v-6Zm0-3.25h1.5v1.5h-1.5V7.25Z"
        />
      </Glyph>
    ),
  },
};

export function NavItemIcon({
  id,
  active,
}: {
  id: PageId;
  active?: boolean;
}) {
  const item = ICONS[id];
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors",
        active
          ? "bg-primary-foreground/18 text-primary-foreground"
          : item.tone,
      )}
    >
      {item.node(!!active)}
    </span>
  );
}
