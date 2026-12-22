import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { internalPath } from "@/lib/internal-path";

/**
 * Markdown mínimo e seguro para as respostas do assistente (sem HTML bruto):
 * parágrafos, listas, títulos, **negrito**, _itálico_, `código` e links internos ou https.
 */

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|(?<![\w*])_[^_\n]+_(?!\w)|(?<![\w*])\*[^*\n]+\*(?![\w*]))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > last) out.push(text.slice(last, index));
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith("**")) {
      out.push(
        <strong key={key} className="font-semibold text-fg">
          {renderInline(token.slice(2, -2), key)}
        </strong>,
      );
    } else if (token.startsWith("`")) {
      out.push(
        <code key={key} className="rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-[0.85em] text-fg">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const close = token.indexOf("](");
      const label = token.slice(1, close);
      const href = token.slice(close + 2, -1);
      const internal = internalPath(href);
      if (internal) {
        out.push(
          <Link key={key} href={internal} className="font-medium text-accent-bright underline decoration-accent/40 underline-offset-[3px] hover:decoration-accent-bright">
            {label}
          </Link>,
        );
      } else if (/^https:\/\/[^\s]+$/i.test(href)) {
        out.push(
          <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-bright underline decoration-accent/40 underline-offset-[3px]">
            {label}
          </a>,
        );
      } else {
        out.push(label);
      }
    } else {
      out.push(
        <em key={key} className="text-muted">
          {renderInline(token.slice(1, -1), key)}
        </em>,
      );
    }
    last = index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: "p"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[]; start: number }
  | { type: "h"; text: string };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  for (const raw of lines) {
    const line = raw.trimEnd();
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ type: "p", lines: [] });
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (bullet) {
      if (last?.type === "ul") last.items.push(bullet[1]);
      else blocks.push({ type: "ul", items: [bullet[1]] });
      continue;
    }
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      if (last?.type === "ol") last.items.push(numbered[2]);
      else blocks.push({ type: "ol", items: [numbered[2]], start: Number(numbered[1]) });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "h", text: heading[1] });
      continue;
    }
    if (last?.type === "p" && last.lines.length > 0) last.lines.push(line);
    else blocks.push({ type: "p", lines: [line] });
  }
  return blocks.filter((b) => b.type !== "p" || b.lines.length > 0);
}

export function Markdown({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-fg/90">
      {blocks.map((b, bi) => {
        const key = `b${bi}`;
        if (b.type === "h") {
          return (
            <p key={key} className="pt-1 text-[15px] font-semibold text-fg">
              {renderInline(b.text, key)}
            </p>
          );
        }
        if (b.type === "ul") {
          return (
            <ul key={key} className="space-y-1.5">
              {b.items.map((item, ii) => (
                <li key={ii} className="relative pl-4 before:absolute before:left-0 before:top-[0.7em] before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-accent/70">
                  {renderInline(item, `${key}-${ii}`)}
                </li>
              ))}
            </ul>
          );
        }
        if (b.type === "ol") {
          return (
            <ol key={key} start={b.start} className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-dim">
              {b.items.map((item, ii) => (
                <li key={ii} className="pl-1">
                  {renderInline(item, `${key}-${ii}`)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={key}>
            {b.lines.map((line, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(line, `${key}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
