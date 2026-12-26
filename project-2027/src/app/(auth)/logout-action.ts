"use server";

import { redirect } from "next/navigation";
import { destroySession } from "@/lib/auth/session";

// Num arquivo só seu: o botão de sair está em todas as telas, que assim não carregam o código do cadastro e da entrada.

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/entrar");
}
