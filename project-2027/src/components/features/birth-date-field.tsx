"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Input, Label } from "@/components/ui/field";
import { birthDateText, readBirthDate, typeBirthDate } from "@/lib/birth-date";
import { cn } from "@/lib/cn";

const noSubscribe = () => () => {};
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Data de nascimento digitada (dd/mm/aaaa) no teclado de números, com a idade na hora para a pessoa
 * conferir o ano. Envia aaaa-mm-dd no campo `name`, como o calendário do navegador enviava; quem
 * decide se a idade serve continua sendo o servidor.
 */
export function BirthDateField({
  label = "Data de nascimento",
  hint,
  minAge,
  tooYoung,
  value = "",
  onChange,
  id = "birthDate",
  name = "birthDate",
}: {
  label?: string;
  hint?: string;
  /** Abaixo desta idade, a explicação some e entra `tooYoung`. */
  minAge?: number;
  tooYoung?: string;
  /** Data inicial (aaaa-mm-dd). */
  value?: string;
  /** Recebe aaaa-mm-dd, ou "" enquanto a data não estiver completa. */
  onChange?: (iso: string) => void;
  id?: string;
  name?: string;
}) {
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [text, setText] = useState(() => birthDateText(value));
  const [left, setLeft] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const read = readBirthDate(text, today);
  const under = minAge !== undefined && read.age !== null && read.age < minAge;

  // Incompleta ou inexistente, o próprio navegador aponta o campo ao enviar.
  useEffect(() => {
    input.current?.setCustomValidity(read.problem ?? "");
  }, [read.problem]);

  // Data pela metade só vira aviso depois de sair do campo: antes, a pessoa ainda está digitando.
  const problem = read.problem !== null && (left || text.length === 10) ? read.problem : null;
  const warning = problem ?? (under ? (tooYoung ?? null) : null);

  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        ref={input}
        id={id}
        inputMode="numeric"
        autoComplete="bday"
        placeholder="dd/mm/aaaa"
        maxLength={14}
        required
        value={text}
        onChange={(e) => {
          const next = typeBirthDate(e.target.value);
          setText(next);
          onChange?.(readBirthDate(next, today).iso ?? "");
        }}
        onBlur={() => setLeft(true)}
        aria-invalid={warning ? true : undefined}
        aria-describedby={`${id}-ajuda`}
        className="num text-lg tracking-wide placeholder:font-sans placeholder:text-base placeholder:tracking-normal"
      />
      <input type="hidden" name={name} value={read.iso ?? ""} />
      <p id={`${id}-ajuda`} role="status" className={cn("mt-1.5 text-xs leading-relaxed", warning ? "text-warn" : "text-dim")}>
        {warning ?? (
          <>
            {read.age !== null && <span className="font-semibold text-fg">Você tem {read.age} anos. </span>}
            {hint}
          </>
        )}
      </p>
    </div>
  );
}
