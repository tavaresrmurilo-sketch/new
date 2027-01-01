# Passkeys no painel administrativo

Como o administrador prova a identidade para abrir `/admin`, o que o servidor confere e como recuperar o acesso.

## O que muda no uso

1. Entre no app como sempre e abra `/admin`.
2. Toque em **Verificar identidade**: o aparelho pede o Face ID, a digital ou o bloqueio de tela.
3. A verificação vale por 12 horas naquele navegador.

O login no app (código por e-mail, Google ou senha) continua igual e **não basta** para abrir o painel nem para cadastrar um aparelho.

## Cadastrar o primeiro aparelho

1. Abra `/admin` no aparelho. A tela pede uma prova de que é você. Serve uma destas:
   - um código de recuperação que você já tenha;
   - o código de ativação, para quem acabou de ser nomeado administrador;
   - o token do servidor: na Vercel, projeto do app › **Settings › Environment Variables** › `ADMIN_SETUP_TOKEN`.
2. Na tela **Proteja o painel**, dê um nome ao aparelho (opcional) e toque em **Cadastrar este aparelho**.
3. Confirme com o Face ID, a digital ou o bloqueio de tela.
4. Guarde os 10 códigos de recuperação (gerenciador de senhas ou papel). Eles aparecem uma única vez e substituem os anteriores.

Outros aparelhos: abra **Administração › Dispositivos** no aparelho novo (a primeira entrada nele usa um código de recuperação ou o autenticador) e toque em **Cadastrar este aparelho**. O limite é de 10 por conta.

## O que cada aparelho precisa

O nome na tela muda com o fabricante: **chave-senha** no iPhone e no Mac, **chave de acesso** no Android e no Windows. É tudo passkey.

| Aparelho | Requisito do fabricante | Observação |
|---|---|---|
| iPhone e iPad | Chaves do iCloud e autenticação de dois fatores da Conta Apple ativadas ([Apple](https://support.apple.com/guide/iphone/use-passkeys-to-sign-in-to-websites-and-apps-iphf538ea8d0/ios)). Para conferir: Ajustes › seu nome › iCloud › Ver tudo › Senhas › **Sincronizar este iPhone** ([Apple](https://support.apple.com/en-us/109016)) | Face ID, Touch ID ou código. Sincroniza com os outros aparelhos da mesma Conta Apple |
| Mac | O mesmo do iPhone | Touch ID ou senha do Mac |
| Samsung | One UI 6 ou mais nova para salvar no Samsung Pass ([Samsung](https://www.samsung.com/latin_en/support/apps-services/how-to-create-and-use-a-passkey-in-samsung-pass/)) | Use o Samsung Internet para o Samsung Pass. Em versões anteriores, vale a regra do Android |
| Android | Android 9 ou mais novo, com bloqueio de tela ([Google](https://developers.google.com/identity/passkeys/supported-environments)) | Digital, rosto, PIN ou padrão; fica no Gerenciador de senhas do Google |
| Windows | Windows 10 ou mais novo com o Windows Hello configurado ([Microsoft](https://support.microsoft.com/en-gb/accounts-billing/security/what-are-passkeys-why-they-matter)) | Rosto, digital ou PIN |

Nenhum deles precisa de aplicativo adicional.

## Alternativas e recuperação

- **Aplicativo autenticador:** em **Administração › Segurança**, configure ou renove a chave. A chave nova só vale depois de confirmada com o primeiro código; nesse momento a anterior deixa de valer e as outras sessões precisam se verificar de novo. Uma chave mostrada e não confirmada vence em 10 minutos.
- **Códigos de recuperação:** 10, cada um vale uma vez. Gerar novos invalida os antigos.
- **Perdeu tudo:** em `/admin/verificar`, abra **Perdi os aparelhos e os códigos** e use o `ADMIN_SETUP_TOKEN`. Ele só funciona junto com o login de uma conta administradora. Se houver outro administrador, ele também pode retirar o seu papel e nomear você de novo, o que gera um código de ativação.
- **Aparelho perdido ou roubado:** revogue em **Administração › Dispositivos**. A passkey para de valer na hora.
- **Administrador novo:** ao nomear alguém, o painel mostra uma única vez o código de ativação (7 dias, uso único). Entregue pessoalmente ou por um canal seguro.
- **Administrador retirado:** passkeys, autenticador, códigos e sessões verificadas da pessoa deixam de valer no mesmo momento.

## O que o servidor confere

- **Desafio:** aleatório, um por sessão e por finalidade (cadastro ou verificação), válido por 5 minutos e apagado no primeiro uso, mesmo que a conferência falhe. No banco fica só um HMAC dele.
- **Origem e RP ID:** precisam ser os do `APP_URL`. O cabeçalho `Host` do pedido não é usado, exceto depois de uma troca de domínio, para escolher entre os dois endereços configurados (`APP_URL` e `APP_URL_ANTERIOR`).
- **Assinatura:** com a chave pública guardada no cadastro (ES256, RS256 ou Ed25519), pela biblioteca [SimpleWebAuthn](https://simplewebauthn.dev).
- **Verificação da pessoa:** o aparelho precisa confirmar a biometria ou o bloqueio de tela; só o toque é recusado.
- **Conta e sessão:** a credencial precisa ser da conta que está na sessão e não estar revogada.
- **Contador:** se não avançar num aparelho que o usa, a resposta é recusada (possível cópia da chave).
- **Tentativas:** 10 respostas recusadas em 15 minutos bloqueiam as passkeys naquela sessão. Códigos e token têm limite por conta: 5 erros em 15 minutos e 20 em um dia.
- **Mudanças sensíveis:** cadastrar ou revogar aparelhos, renovar a chave e gerar códigos exigem uma verificação feita nos últimos 10 minutos.
- **Registro:** cadastro, uso, recusa, revogação, renomeação, renovação e recuperação entram na auditoria, com o navegador e sem chaves nem códigos.

## Dados guardados

Tabela `admin_passkeys`: identificador e chave pública da credencial, contador, modelo do gerenciador (AAGUID), nome dado ao aparelho e datas. Tabela `webauthn_challenges`: desafios pendentes, apagados no uso ou na limpeza diária. **Biometria e chave privada nunca saem do aparelho.** Aparelhos revogados são apagados depois de 1 ano. A exportação dos dados da pessoa traz os nomes e as datas dos aparelhos, sem chaves.

## Limites conhecidos

- As passkeys valem só no endereço em que foram criadas. Se o domínio do app mudar, as antigas continuam abrindo o painel pelo endereço antigo; no novo, entre com um código de recuperação ou com o token e cadastre os aparelhos. Ver [`dominio-e-continuidade.md`](dominio-e-continuidade.md).
- Uma passkey sincronizada depende da segurança da conta em que está (Conta Apple ou Google): mantenha a verificação em duas etapas dela ativa.
- O `ADMIN_SETUP_TOKEN` é a chave de última instância. Guarde-o como uma senha e troque-o na Vercel se alguém mais tiver visto.

## Testes

- **Regras e ataques:** `tests/integration/passkeys.test.ts`, com um autenticador em software que assina de verdade e também adultera respostas.
- **Navegador:** `tests/e2e/painel-passkeys.spec.ts`, com autenticadores virtuais do Chrome. Simulam a biometria; não substituem o teste em aparelhos físicos.
