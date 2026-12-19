/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FOKUS, verlinke, zielVonLink, type FokusZiel } from '@/lib/pruefergebnis/atlasLinks';

/**
 * An Atlas answer as formatted text: headings, paragraphs, lists, bold, tables (border, header row, scrolls sideways).
 * react-markdown builds React elements and does not pass raw HTML through (no rehype-raw), so the answer cannot inject markup.
 */
const KOMPONENTEN: Components = {
  h1: (p) => <h3 className="mb-1 mt-3 text-sm font-semibold first:mt-0" {...p} />,
  h2: (p) => <h4 className="mb-1 mt-3 text-sm font-semibold first:mt-0" {...p} />,
  h3: (p) => <h5 className="mb-1 mt-2 text-xs font-semibold first:mt-0" {...p} />,
  h4: (p) => <h5 className="mb-1 mt-2 text-xs font-semibold first:mt-0" {...p} />,
  p: (p) => <p className="my-1.5 first:mt-0 last:mb-0" {...p} />,
  ul: (p) => <ul className="my-1.5 ml-4 list-disc space-y-0.5" {...p} />,
  ol: (p) => <ol className="my-1.5 ml-4 list-decimal space-y-0.5" {...p} />,
  li: (p) => <li className="leading-snug" {...p} />,
  strong: (p) => <strong className="font-semibold" {...p} />,
  a: (p) => <a className="underline underline-offset-2" target="_blank" rel="noreferrer" {...p} />,
  code: (p) => <code className="rounded bg-muted px-1 py-0.5 text-xs" {...p} />,
  pre: (p) => <pre className="my-2 overflow-x-auto rounded bg-muted p-2 text-xs" {...p} />,
  blockquote: (p) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground" {...p} />,
  hr: (p) => <hr className="my-3" {...p} />,
  table: (p) => (
    <div className="my-2 overflow-x-auto rounded border">
      <table className="w-full border-collapse text-xs" {...p} />
    </div>
  ),
  thead: (p) => <thead className="bg-muted" {...p} />,
  th: (p) => <th className="border-b border-r px-2 py-1 text-left font-semibold last:border-r-0" {...p} />,
  td: (p) => <td className="border-b border-r px-2 py-1 align-top last:border-r-0" {...p} />,
};

/** ATL.7: with `ziele`, the names of the model in the text are links that mark them in 3D. */
export function AtlasMarkdown({ text, ziele, zeige }: { text: string; ziele?: ReadonlyMap<string, FokusZiel>; zeige?: (ziel: FokusZiel) => void }) {
  const komponenten: Components = !ziele?.size || !zeige ? KOMPONENTEN : {
    ...KOMPONENTEN,
    a: ({ href, children, node, ...p }) => {
      const ziel = href?.startsWith(FOKUS) ? zielVonLink(ziele, href.slice(FOKUS.length)) : undefined;
      return ziel
        ? <button type="button" className="cursor-pointer text-primary underline underline-offset-2" title="Im 3D zeigen (nochmals klicken: aufheben)" onClick={() => zeige(ziel)}>{children}</button>
        : <a className="underline underline-offset-2" target="_blank" rel="noreferrer" href={href} {...p}>{children}</a>;
    },
  };
  return (
    <div className="break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={komponenten}>
        {ziele && zeige ? verlinke(text, ziele) : text}
      </ReactMarkdown>
    </div>
  );
}
