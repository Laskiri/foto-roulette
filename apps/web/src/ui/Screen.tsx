import type { ReactNode } from 'react';

/** The frame of every phone screen: full dynamic height, safe-area insets and a centred column. */
export function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="screen">
      <h1 className="screen-title">{title}</h1>
      {children}
    </main>
  );
}
