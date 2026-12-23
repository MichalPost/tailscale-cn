import type { ReactNode } from "react";
import type { PageId } from "@/lib/pages";
import { cn } from "@/lib/utils";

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
      className={cn("size-4 shrink-0 transition-colors", className)}
    >
      {children}
    </svg>
  );
}

const GLYPHS: Record<PageId, ReactNode> = {
  overview: (
    <path
      fill="currentColor"
      d="M12 3.2 20 7.4v9.2L12 20.8 4 16.6V7.4L12 3.2Zm0 2.2L6.2 8.4v7.2L12 18.6l5.8-3V8.4L12 5.4Zm0 3.3a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.6Z"
    />
  ),
  direct: (
    <path
      fill="currentColor"
      d="M13.2 2.8 5.4 13.1a.75.75 0 0 0 .6 1.2h5.1l-1.3 6.5a.55.55 0 0 0 .98.44l7.8-10.3a.75.75 0 0 0-.6-1.2h-5.1l1.3-6.5a.55.55 0 0 0-.98-.44Z"
    />
  ),
  topology: (
    <>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
      <circle cx="5.2" cy="6.5" r="1.9" fill="currentColor" />
      <circle cx="18.8" cy="6.5" r="1.9" fill="currentColor" />
      <circle cx="5.8" cy="18" r="1.9" fill="currentColor" />
      <circle cx="18.2" cy="18" r="1.9" fill="currentColor" />
      <path
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        d="M6.8 7.8 10 10.4M17.2 7.8 14 10.4M7.2 16.7 10.1 13.8M16.8 16.7 13.9 13.8"
      />
    </>
  ),
  devices: (
    <path
      fill="currentColor"
      d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H13v2h2.5a.75.75 0 0 1 0 1.5h-7a.75.75 0 0 1 0-1.5H11v-2H5.5A1.5 1.5 0 0 1 4 14.5v-9Zm1.5 0v9h13v-9h-13Z"
    />
  ),
  exit: (
    <path
      fill="currentColor"
      d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.6a7.4 7.4 0 1 0 0 14.8 7.4 7.4 0 0 0 0-14.8Zm.8 3.1 3.7 3.7a.8.8 0 0 1 0 1.13l-3.7 3.7-1.13-1.13 2.33-2.34H7.5v-1.6h6.5L11.67 8.83 12.8 7.7Z"
    />
  ),
  network: (
    <path
      fill="currentColor"
      d="M12 3a2.8 2.8 0 0 1 .8 5.48V11h3.7a2.3 2.3 0 0 1 2.3 2.3v1.4a2.8 2.8 0 1 1-1.6 0v-1.4a.7.7 0 0 0-.7-.7h-3.7v2.12a2.8 2.8 0 1 1-1.6 0V12.6H7.5a.7.7 0 0 0-.7.7v1.4a2.8 2.8 0 1 1-1.6 0v-1.4A2.3 2.3 0 0 1 7.5 11h3.7V8.48A2.8 2.8 0 0 1 12 3Z"
    />
  ),
  prefs: (
    <path
      fill="currentColor"
      d="M10.3 3.5h3.4l.4 2.1c.57.2 1.1.5 1.58.88l2-1 1.7 3-1.58 1.48c.1.34.15.68.15 1.04s-.05.7-.15 1.04l1.58 1.48-1.7 3-2-1c-.48.38-1.01.68-1.58.88l-.4 2.1h-3.4l-.4-2.1a6.7 6.7 0 0 1-1.58-.88l-2 1-1.7-3 1.58-1.48A5.8 5.8 0 0 1 6.05 11c0-.36.05-.7.15-1.04L4.62 8.48l1.7-3 2 1c.48-.38 1.01-.68 1.58-.88l.4-2.1ZM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z"
    />
  ),
  files: (
    <>
      <path
        fill="currentColor"
        d="M5 4.5A1.5 1.5 0 0 1 6.5 3h4.8l1.9 1.9h5.3A1.5 1.5 0 0 1 20 6.4v11.1a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 5 17.5v-13Zm1.5 0v13h12V6.4h-5.9L10.7 4.5H6.5Z"
      />
      <path
        fill="currentColor"
        d="M12 8.8a.75.75 0 0 1 .75.75v3.2l1.2-1.2a.75.75 0 1 1 1.06 1.06l-2.48 2.48a.75.75 0 0 1-1.06 0l-2.48-2.48a.75.75 0 0 1 1.06-1.06l1.2 1.2v-3.2A.75.75 0 0 1 12 8.8Z"
      />
    </>
  ),
  drive: (
    <>
      <path
        fill="currentColor"
        d="M4 7.2A2.2 2.2 0 0 1 6.2 5h5.1l1.8 1.8h4.7A2.2 2.2 0 0 1 20 9v7.8a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 16.8V7.2Zm2.2-.6a.6.6 0 0 0-.6.6v9.6c0 .33.27.6.6.6h11.6a.6.6 0 0 0 .6-.6V9a.6.6 0 0 0-.6-.6h-5.3L10.7 6.6H6.2Z"
      />
      <path fill="currentColor" d="M8 13.4h8v1.4H8v-1.4Zm0-2.8h5v1.4H8v-1.4Z" />
    </>
  ),
  serve: (
    <path
      fill="currentColor"
      d="M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5v3A1.5 1.5 0 0 1 17.5 10h-11A1.5 1.5 0 0 1 5 8.5v-3Zm1.5 0v3h11v-3h-11ZM5 12.5A1.5 1.5 0 0 1 6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 15.5v-3Zm1.5 0v3h11v-3h-11ZM7.5 6.4H9v1.2H7.5V6.4Zm0 7H9v1.2H7.5v-1.2Z"
    />
  ),
  tools: (
    <path
      fill="currentColor"
      d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.6a7.4 7.4 0 1 0 0 14.8 7.4 7.4 0 0 0 0-14.8Zm3.6 3.8-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Zm-3.6 2.6a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"
    />
  ),
  profiles: (
    <path
      fill="currentColor"
      d="M9 5a3.1 3.1 0 1 1 0 6.2A3.1 3.1 0 0 1 9 5Zm7 1a2.6 2.6 0 1 1 0 5.2A2.6 2.6 0 0 1 16 6ZM4 17c0-2.3 2.1-4 5-4s5 1.7 5 4v1.2H4V17Zm9.8-.3c.4-1.5 1.8-2.7 3.9-2.7 2 0 3.3 1 3.6 2.7v1.5h-7.5v-1.5Z"
    />
  ),
  cloud: (
    <path
      fill="currentColor"
      d="M12.4 5.5a4.9 4.9 0 0 1 4.76 3.7A4.1 4.1 0 0 1 17.4 17.3H7.6a4.4 4.4 0 0 1-.68-8.75A4.9 4.9 0 0 1 12.4 5.5Z"
    />
  ),
  account: (
    <path
      fill="currentColor"
      d="M12 4a3.8 3.8 0 1 1 0 7.6A3.8 3.8 0 0 1 12 4ZM5.6 18.2c0-2.6 2.6-4.5 6.4-4.5s6.4 1.9 6.4 4.5v1.6H5.6v-1.6Z"
    />
  ),
  about: (
    <path
      fill="currentColor"
      d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.6a7.4 7.4 0 1 0 0 14.8 7.4 7.4 0 0 0 0-14.8Zm-.75 5.9h1.5v5.8h-1.5v-5.8Zm0-2.9h1.5v1.5h-1.5V7.6Z"
    />
  ),
};

export function NavItemIcon({
  id,
  active,
}: {
  id: PageId;
  active?: boolean;
}) {
  return (
    <Glyph
      className={cn(
        active
          ? "text-primary"
          : "text-muted-foreground group-hover/nav:text-foreground",
      )}
    >
      {GLYPHS[id]}
    </Glyph>
  );
}
