"use client";

import { useEffect } from "react";
import { resumeSuccess } from "@/lib/client/notices";

/** Mostra, já na versão nova, a confirmação de quem salvou numa tela aberta desde a versão anterior. */
export function ResumedSuccess() {
  useEffect(resumeSuccess, []);
  return null;
}
