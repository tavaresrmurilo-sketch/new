"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { adminCreateCoupon, adminReplyTicket, claimFirstAdmin, createAnnouncement, deleteUserAccount, grantPremiumDays, saveReleaseNotes } from "../actions";

export function DeleteUserForm({ id }: { id: string }) {
  return (
    <ActionForm action={deleteUserAccount} className="space-y-3" confirmMessage="Excluir esta conta e todos os dados dela? Isso não pode ser desfeito.">
      <input type="hidden" name="id" value={id} />
      <Field label="Digite o e-mail da conta para confirmar" htmlFor="adm-del">
        <Input id="adm-del" name="confirm" type="email" autoComplete="off" required />
      </Field>
      <SubmitButton variant="danger">Excluir conta definitivamente</SubmitButton>
    </ActionForm>
  );
}

export function AnnouncementForm() {
  return (
    <ActionForm action={createAnnouncement} resetOnSuccess className="space-y-4">
      <Field label="Título" htmlFor="an-title">
        <Input id="an-title" name="title" required minLength={3} maxLength={80} placeholder="Ex.: Novidade no plano da semana" />
      </Field>
      <Field label="Mensagem" htmlFor="an-body" hint="Até 600 caracteres. Aparece no topo do app.">
        <Textarea id="an-body" name="body" rows={3} required minLength={5} maxLength={600} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Público" htmlFor="an-aud">
          <Select id="an-aud" name="audience" defaultValue="todos">
            <option value="todos">Todas as pessoas</option>
            <option value="free">Plano Free</option>
            <option value="premium">Plano Premium</option>
          </Select>
        </Field>
        <Field label="Destaque" htmlFor="an-level">
          <Select id="an-level" name="level" defaultValue="info">
            <option value="info">Informativo</option>
            <option value="importante">Importante</option>
          </Select>
        </Field>
        <Field label="Exibir por (dias)" htmlFor="an-days">
          <Input id="an-days" name="days" type="number" inputMode="numeric" min={1} max={60} defaultValue={7} required />
        </Field>
      </div>
      <Checkbox id="an-push" name="push" label="Também enviar como notificação para os aparelhos inscritos (no máximo um comunicado por notificação a cada 24 horas)." />
      <SubmitButton>Publicar comunicado</SubmitButton>
    </ActionForm>
  );
}

export function ClaimAdminForm() {
  return (
    <ActionForm action={claimFirstAdmin} inlineErrors className="space-y-4">
      <Field label="Token de ativação" htmlFor="adm-token" hint="Valor da variável ADMIN_SETUP_TOKEN no painel da Vercel (Settings → Environment Variables).">
        <Input id="adm-token" name="token" type="password" autoComplete="off" required />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Ativar administração
      </SubmitButton>
    </ActionForm>
  );
}

export function AdminReplyForm({ id }: { id: string }) {
  return (
    <ActionForm action={adminReplyTicket} resetOnSuccess className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Field label="Resposta da equipe" htmlFor="adm-reply" hint="A pessoa vê a resposta na solicitação e recebe um aviso na central de notificações (o texto não vai na notificação).">
        <Textarea id="adm-reply" name="body" rows={5} required minLength={2} maxLength={3000} />
      </Field>
      <SubmitButton>Enviar resposta</SubmitButton>
    </ActionForm>
  );
}

export function CouponForm() {
  return (
    <ActionForm action={adminCreateCoupon} resetOnSuccess className="space-y-3">
      <Field label="Código" htmlFor="cp-code" hint="De 4 a 24 letras, números ou hífen (ex.: BEMVINDO30).">
        <Input id="cp-code" name="code" required minLength={4} maxLength={24} autoCapitalize="characters" className="uppercase" />
      </Field>
      <Field label="Descrição" htmlFor="cp-desc">
        <Input id="cp-desc" name="description" required minLength={3} maxLength={120} placeholder="Ex.: Lançamento para a academia parceira" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dias de Premium" htmlFor="cp-days">
          <Input id="cp-days" name="premiumDays" type="number" inputMode="numeric" min={1} max={365} defaultValue={30} required />
        </Field>
        <Field label="Limite de usos" htmlFor="cp-max" hint="Vazio = sem limite">
          <Input id="cp-max" name="maxRedemptions" type="number" inputMode="numeric" min={1} max={100000} />
        </Field>
      </div>
      <Field label="Válido até (opcional)" htmlFor="cp-exp">
        <Input id="cp-exp" name="expiresAt" type="date" />
      </Field>
      <SubmitButton>Criar cupom</SubmitButton>
    </ActionForm>
  );
}

export function GrantPremiumForm({ id }: { id: string }) {
  return (
    <ActionForm action={grantPremiumDays} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Field label="Premium por (dias, sem cobrança)" htmlFor="gp-days" className="w-48">
        <Input id="gp-days" name="days" type="number" inputMode="numeric" min={1} max={365} defaultValue={30} required />
      </Field>
      <SubmitButton variant="secondary" size="sm">
        Conceder
      </SubmitButton>
    </ActionForm>
  );
}

export function ReleaseNotesForm({ id, notes }: { id: string; notes: string | null }) {
  return (
    <ActionForm action={saveReleaseNotes} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <Textarea name="notes" rows={2} maxLength={1000} defaultValue={notes ?? ""} aria-label="Novidades desta versão" placeholder="Novidades em linguagem simples (aparecem na central de ajuda). Vazio = não mostrar." />
      <SubmitButton variant="secondary" size="sm">
        Salvar novidades
      </SubmitButton>
    </ActionForm>
  );
}
