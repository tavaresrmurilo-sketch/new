import { CheckCircle2, Circle, Flame, Trophy } from "lucide-react";
import { Meter } from "@/components/charts/stat-tile";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Link from "@/components/ui/link";
import type { Level, Mission } from "@/lib/gamification/engine";

/** Nível, sequência e as missões de hoje (no painel Hoje e em Conquistas). */
export function MissionsCard({ level, streak, missions, className, showLink = true }: { level: Level; streak: number; missions: Mission[]; className?: string; showLink?: boolean }) {
  const done = missions.filter((m) => m.done).length;
  return (
    <Card className={className}>
      <CardHeader
        label="Missões de hoje"
        icon={<Trophy className="size-3.5" />}
        title={`${done} de ${missions.length} feitas`}
        href={showLink ? "/evolucao/conquistas" : undefined}
        hrefLabel={showLink ? "Conquistas" : undefined}
      />
      <CardBody className="pt-3">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-fg">
              Nível {level.level} · {level.title}
            </p>
            <Meter value={level.points - level.floor} max={level.next - level.floor} tone="accent" label={`Progresso para o nível ${level.level + 1}`} className="mt-1.5" />
            <p className="mt-1 text-xs text-dim">
              {level.points.toLocaleString("pt-BR")} pontos · faltam {(level.next - level.points).toLocaleString("pt-BR")} para o nível {level.level + 1}
            </p>
          </div>
          <div role="img" className="flex shrink-0 flex-col items-center rounded-2xl border border-line bg-surface-2 px-3 py-2" aria-label={`${streak} ${streak === 1 ? "dia seguido" : "dias seguidos"} de constância`}>
            <Flame className="size-4 text-warn" aria-hidden />
            <span className="num text-xl font-bold leading-none text-fg">{streak}</span>
            <span className="text-xs text-dim">{streak === 1 ? "dia" : "dias"}</span>
          </div>
        </div>
        <ul className="mt-4 space-y-1.5">
          {missions.map((m) => (
            <li key={m.key}>
              <Link href={m.href} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-[14px] transition-colors hover:bg-surface-2">
                {m.done ? <CheckCircle2 className="size-4.5 shrink-0 text-ok" aria-label="feita" /> : <Circle className="size-4.5 shrink-0 text-dim" aria-label="pendente" />}
                <span className={m.done ? "text-muted line-through" : "text-fg"}>{m.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
