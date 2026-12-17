"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { adminReplyTicket, claimFirstAdmin, createAnnouncement, deleteUserAccount } from "../actions";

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
    <ActionForm action={claimFirstAdmin} className="space-y-4">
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
