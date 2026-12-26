"use client";

import type { ComponentProps } from "react";
import AppError from "./(app)/error";

/** Falha antes de as telas ficarem prontas (o banco não respondeu, por exemplo): a mesma mensagem, sem a moldura do app. */
export default function RootError(props: ComponentProps<typeof AppError>) {
  return (
    <main className="bg-bg flex min-h-dvh items-center justify-center px-6">
      <AppError {...props} />
    </main>
  );
}
