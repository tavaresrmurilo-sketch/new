import { CalendarCheck2, Check, Flame, Gift, Heart, Leaf, Moon, NotebookPen, Scale, Swords, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { Meter } from "@/components/charts/stat-tile";
import { ConsistencyCalendar } from "@/components/gamification/consistency-calendar";
import { MissionsCard } from "@/components/gamification/missions-card";
import { ShareButton } from "@/components/gamification/share-button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Link from "@/components/ui/link";
import { PageHeader } from "@/components/ui/page-header";
import { DropIcon, DumbbellIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getGamification } from "@/lib/data/gamification";
import { shareText, type Achievement } from "@/lib/gamification/engine";
import { EvoNav } from "../_components/evo-nav";

export const metadata: Metadata = { title: "Conquistas" };

const ICON: Record<Achievement["icon"], React.ComponentType<{ className?: string }>> = {
  dumbbell: DumbbellIcon,
  flame: Flame,
  droplet: DropIcon,
  moon: Moon,
  leaf: Leaf,
  heart: Heart,
  check: Check,
  trophy: Trophy,
  scale: Scale,
  notebook: NotebookPen,
  gift: Gift,
};

export default async function AchievementsPage() {
  const { user, profile, today, sleep } = await getContext();
  const g = await getGamification(user.id, profile, today, sleep);
  const unlocked = g.achievements.filter((a) => a.unlocked);
  const locked = g.achievements.filter((a) => !a.unlocked).sort((a, b) => b.current / b.target - a.current / a.target);

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Conquistas"
        subtitle="Níveis, missões e medalhas que valorizam a constância — inclusive os dias de descanso. Nada aqui premia peso, dieta ou treinar todos os dias."
        actions={<ShareButton text={shareText(g.level, g.streak, unlocked.length)} />}
      />
      <EvoNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <MissionsCard level={g.level} streak={g.streak} missions={g.missions} className="lg:col-span-5" showLink={false} />

        <Card className="lg:col-span-7">
          <CardHeader label="Desafios da semana" icon={<Swords className="size-3.5" />} title="Mudam toda segunda-feira" />
          <CardBody className="pt-3">
            <ul className="space-y-4">
              {g.challenges.map((c) => (
                <li key={c.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className={cn("text-[14px] font-semibold", c.done ? "text-ok" : "text-fg")}>
                      {c.done && <Check className="mr-1 inline size-4" aria-hidden />}
                      {c.title}
                    </p>
                    <span className="num shrink-0 text-sm text-muted">
                      {c.current}/{c.target}
                    </span>
                  </div>
                  <p className="text-xs text-muted">{c.description}</p>
                  <Meter value={c.current} max={c.target} tone={c.done ? "ok" : "accent"} label={`${c.title}: ${c.current} de ${c.target}`} className="mt-2" />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        <Card className="lg:col-span-12">
          <CardHeader label="Constância" icon={<CalendarCheck2 className="size-3.5" />} title="Últimas 12 semanas" />
          <CardBody className="pt-3">
            <ConsistencyCalendar days={g.days} start={g.start} today={today} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-12">
          <CardHeader label="Medalhas" icon={<Trophy className="size-3.5" />} title={`${unlocked.length} de ${g.achievements.length} conquistadas`} />
          <CardBody className="pt-3">
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[...unlocked, ...locked].map((a) => {
                const Icon = ICON[a.icon];
                return (
                  <li key={a.key} className={cn("flex items-start gap-3 rounded-card border bg-surface p-3.5", a.unlocked ? "border-card-line" : "border-line")}>
                    <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", a.unlocked ? "bg-gold-soft text-gold" : "bg-surface-3 text-dim")}>
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[14px] font-semibold", a.unlocked ? "text-fg" : "text-muted")}>{a.title}</p>
                      <p className="text-xs leading-relaxed text-muted">{a.description}</p>
                      {!a.unlocked && <Meter value={a.current} max={a.target} tone="accent" label={`${a.title}: ${a.current} de ${a.target}`} className="mt-2" />}
                      <p className="mt-1 text-xs text-dim">{a.unlocked ? "Conquistada" : `${a.current} de ${a.target}`}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      </div>
      <p className="mt-6 text-xs leading-relaxed text-dim">
        O nível vem dos seus pontos, que medem constância e têm teto por dia: descansar vale o mesmo que treinar, e treinar duas vezes não soma.{" "}
        <Link href="/evolucao/ranking" className="font-semibold text-go hover:underline">
          Ver como os pontos funcionam
        </Link>
      </p>
    </div>
  );
}
