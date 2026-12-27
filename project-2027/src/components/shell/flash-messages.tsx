"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { resumeSuccess } from "@/lib/client/notices";

const MESSAGES: Record<string, Record<string, string>> = {
  email: { confirmado: "E-mail confirmado. Obrigado!" },
  acesso: { renovado: "E-mail confirmado. Por segurança, a senha antiga e os outros aparelhos desta conta foram desligados. Se quiser, crie uma senha em Ajustes." },
  senha: { alterada: "Senha alterada. Os outros aparelhos foram desconectados." },
  bemvindo: { "1": "Conta pronta! Veja por onde começar, no seu ritmo." },
  personalizado: {
    "1": "Tudo certo! O painel, as sugestões e os lembretes já seguem as suas respostas.",
    parte: "Respostas guardadas. Para continuar depois, abra Ajustes › Personalizar.",
  },
};

/** Mostra uma vez as confirmações que chegam pela URL (ex.: ?email=confirmado), limpando o endereço, e a que uma recarga interrompeu. */
export function FlashMessages() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(resumeSuccess, []);
  useEffect(() => {
    let shown = false;
    for (const [key, values] of Object.entries(MESSAGES)) {
      const message = values[params.get(key) ?? ""];
      if (message) {
        toast.success(message);
        shown = true;
      }
    }
    if (shown) {
      const next = new URLSearchParams(params);
      for (const key of Object.keys(MESSAGES)) next.delete(key);
      const query = next.toString();
      router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
    }
  }, [params, pathname, router]);
  return null;
}
