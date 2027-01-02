import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { findRoutine } from "@/lib/recovery/mobility";
import { MobilityPlayer } from "./mobility-player";

export async function generateMetadata({ params }: PageProps<"/recuperacao/mobilidade/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: findRoutine(slug)?.name ?? "Mobilidade" };
}

export default async function MobilityRoutinePage({ params }: PageProps<"/recuperacao/mobilidade/[slug]">) {
  await requireUser();
  const { slug } = await params;
  const routine = findRoutine(slug);
  if (!routine) notFound();
  return <MobilityPlayer routine={routine} />;
}
