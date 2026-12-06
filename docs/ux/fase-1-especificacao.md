# Fase 1 do Console — especificação (rascunho)

Rascunho de 05/12/2026. Vem da avaliação em [modernizacao-ux-cx.md](modernizacao-ux-cx.md) e segue as decisões D1–D9, fechadas no mesmo dia. Nada daqui foi implementado.

**Objetivo:** o Console nunca deixa a pessoa sem saber o que aconteceu (carregando, vazio, erro, sem permissão). Também nenhuma ação grave acontece por engano, e tudo o que muda fica no histórico, junto com a própria mudança.

**Fora da Fase 1:**
- sino no topo, busca ⌘K, ordenação e menu ⋯ nas tabelas, primeiros passos e abas no detalhe da empresa (Fase 2);
- boas notícias, linha do tempo "IA ou pessoa", paginação no banco, vidro e `search_path` vazio nas funções antigas (Fase 3).

Seguindo a D1, o celular só precisa servir para consulta e emergência.

---

## 1. Estados em todas as telas

### 1.1 Componente novo: `console/src/components/QueryState.tsx`
Um só componente decide o que mostrar a partir de uma consulta do React Query.

```tsx
<QueryState
  query={q}                       // resultado de useQuery
  skeleton={<OverviewSkeleton />} // opcional; padrão: 3 linhas de Skeleton
  isEmpty={(d) => d.items.length === 0}
  empty={{ icon: Building2, title: 'Nenhuma empresa ainda', text: '…', action: <BrandButton…/> }}
>
  {(data) => /* conteúdo */}
</QueryState>
```

| Situação | O que aparece |
|---|---|
| Carregando pela primeira vez | Esqueleto com o formato da tela (`ui/skeleton.tsx`, que já existe). |
| Erro 403 | Cartão "Você não tem acesso a esta parte do Console." + "Peça a um Dono para mudar o seu papel." Sem botão. |
| Erro 404 | Cartão "Não encontramos este item." + link "Voltar" (para a lista de origem). |
| Outro erro | Cartão com ícone de alerta, "Não foi possível carregar.", a mensagem do servidor em texto menor e o botão **Tentar de novo** (`query.refetch()`). |
| Vazio | Ícone do tipo sobre fundo suave da cor primária (`bg-primary/10 text-primary`), título, uma frase e **uma ação** que resolve, quando houver. |
| Atualizando em segundo plano | Nada muda na tela (sem piscar). |

`consoleApi` já devolve `ConsoleError` com `code`. Falta guardar também o status HTTP (`ConsoleError.status`), para separar 403 e 404 dos outros erros.

### 1.2 Vazios de cada tela (textos)

| Tela | Título | Ação |
|---|---|---|
| Empresas (sem nenhuma) | Nenhuma empresa ainda | — (as empresas nascem nos produtos) · texto: "Elas aparecem aqui quando uma clínica ativa o WhatsApp no produto." |
| Empresas (filtro sem resultado) | Nenhuma empresa com esses filtros | **Limpar filtros** |
| Aplicações | Nenhuma aplicação conectada | **Nova aplicação** (Dono) |
| Créditos → pacotes | Nenhum pacote à venda | **Novo pacote** (Dono) |
| Avaliação | Nenhuma prova ainda | **Rodar** no primeiro par (Dono/Operador) |
| Alertas (abertos) | Tudo funcionando | — (já existe; manter) |
| Configurações → Histórico | Nenhuma alteração registrada ainda | — |

Para quem não pode fazer a ação, ela não aparece, e o texto termina com "Peça a um Dono."

### 1.3 Onde aplicar
Todas as telas com `useQuery`: Visão geral, Empresas, Detalhe da empresa (incluindo os modelos de mensagem), Aplicações (incluindo a janela "Ver avisos"), Provedores, Avaliação (lista e prova), Créditos (as três consultas), Alertas e Configurações (parâmetros, equipe, histórico). Saem todos os `isLoading || !data ? 'Carregando…'`.

### 1.4 Entrada no Console: "sem acesso" ≠ "sem conexão"
`AuthContext.tsx`, na busca de `me`:
- **403** (`not_console_user`) → continua indo para `denied` (tela atual de "sem acesso").
- **Qualquer outro erro** → novo estado `offline`. A tela mostra "Não conseguimos falar com o servidor da Aura." e o botão **Tentar de novo**, que repete a busca de `me`. A pessoa continua logada.

### 1.5 Papel sem permissão dentro da tela
Quando a pessoa tem papel Leitura (ou Operador numa área só do Dono), os formulários desabilitados ganham uma faixa discreta no topo do cartão: "Só um Dono pode alterar estes parâmetros." Vale para Parâmetros, o interruptor de crédito e Provedores (saldo e chave).

---

## 2. Confirmações destrutivas

### 2.1 Componente novo: `console/src/components/ConfirmDialog.tsx`
Feito sobre `ui/alert-dialog.tsx` (que existe e não é usado). Substitui os três `window.confirm`.

Propriedades: `title`, `description`, `confirmLabel`, `tone: 'danger' | 'default'`, `typeToConfirm?: string`, `pending`, `onConfirm`.
- `tone="danger"`: ícone e botão principal em vermelho (`destructive`).
- `typeToConfirm`: mostra um campo com o rótulo "Para confirmar, digite **{valor}**". O botão só ativa quando o texto bate.
- Enquanto `pending`, o botão mostra o giro, fica travado e a janela não fecha.
- O foco inicial vai para **Cancelar**, e Esc fecha (quando não está `pending`).

### 2.2 Onde usar

| Ação | Tela | Título | Texto | Confirmação |
|---|---|---|---|---|
| Desconectar número | Detalhe da empresa | Desconectar o WhatsApp de {empresa}? | "O número {(11) 95021-0668} para de receber e enviar mensagens na hora. Para voltar, a clínica precisa conectar de novo pelo produto." | **D3:** digitar os 4 últimos dígitos do número. Botão: "Desconectar". |
| Nova chave de aplicação | Aplicações | Gerar nova chave para {aplicação}? | "A chave atual para de funcionar na hora. O produto fica sem falar com a Aura até você trocar a chave nos segredos dele." | Botão "Gerar nova chave". |
| Remover pessoa | Configurações → Equipe | Remover o acesso de {e-mail}? | "A pessoa sai do Console na hora. Dá para convidar de novo depois." | Botão "Remover". |

Se o número não tiver telefone (caso raro), a confirmação pede para digitar o nome da empresa.

---

## 3. Formulários

Regras para todos:
1. `<Label htmlFor>` ligado ao `id` do campo.
2. Campo obrigatório com `*` no rótulo e `aria-required`.
3. Validação ao sair do campo e ao enviar. O erro aparece **embaixo do campo**, em vermelho, com `aria-describedby`. O aviso flutuante fica só para erros do servidor que não são de um campo.
4. Botão de enviar travado e com giro enquanto salva. Interruptores também travam (`disabled={mutation.isPending}`) e voltam ao valor anterior se der erro, com aviso.
5. Números: aceitam vírgula e ponto. Texto que não vira número dá "Digite um número." Limites por campo, conforme a tabela.

| Formulário | Campos e regras |
|---|---|
| Adicionar créditos | Pacote* (modo pacote). Créditos* (modo manual): Bônus só aceita valor > 0; Ajuste aceita + ou −, com a dica "Use − para tirar créditos (ex.: −200)". Observação: até 300 caracteres. |
| Nova/editar aplicação | Nome*: 2–80. Identificador*: `^[a-z0-9-]{2,40}$`, com "Só letras minúsculas, números e hífen.". Endereço de avisos: `https://` válido ou vazio. API do produto: `https://` válido ou vazio. |
| Pacote | Nome*: 2–80. Créditos*: inteiro > 0. Preço (R$)*: ≥ 0, mostrado como R$. |
| Provedores | Saldo atual (US$): ≥ 0. Avisar abaixo de (US$): ≥ 0. Os dois "Salvar" travam enquanto salvam. Chave: mínimo 20 caracteres (regra atual), com a dica de formato. |
| Parâmetros | Créditos por US$ 1*: inteiro de 1 a 1.000.000. Alerta de crédito baixo (%)*: 1–100. Modelos: passar a usar `ui/select` (sai o `<select>` nativo). **D9:** esconder "E-mails que recebem alertas" até o envio existir (sem apagar o valor guardado). Ao sair da aba com alterações não salvas: "Você tem alterações não salvas." |
| Convidar pessoa | E-mail*: formato válido. Papel*. O botão trava. |
| Login | "Esqueci a senha": trava; mostra "Enviamos o link" só se der certo, ou o erro em vez disso. |
| Nova senha | Senha*: mínimo 10, com a regra visível embaixo do campo antes de enviar. O botão trava. Se o link expirou: "Este link expirou. Peça outro na tela de entrada." |

Também travam enquanto processam: **Marcar resolvido** (por linha), 👍/👎 da Avaliação (por resposta), **Reenviar com falha** e **Verificar agora**.

---

## 4. Histórico legível

`SettingsPage.tsx`, aba Histórico:
- Incluir no `ACTION_LABEL`:
  - `channel_disconnected` → "Desconectou o número";
  - `eval_rated` → "Avaliou resposta de IA";
  - `turns_viewed` → "Abriu as respostas da IA" (veja o item 6).
- Mostrar o **alvo pelo nome**, não pelo id. A ação `audit` da `console-api` passa a devolver `target_label`, montado no servidor:
  - empresa → nome;
  - canal → "{telefone} · {empresa}";
  - aplicação → nome;
  - pacote → nome;
  - pessoa → e-mail;
  - alerta → título.

  Quando o alvo não existe mais, mostra o que estiver em `detail` (por exemplo, `phone_number`) e, em último caso, o id.
- O Histórico entra no `QueryState` (carregando, erro, vazio).

---

## 5. Escrita e histórico juntos (banco)

**Migração nova:** `supabase/migrations/20261206100000_console_escrita_atomica.sql`. Nenhuma migração antiga é alterada.

Funções novas, todas com:
- `SECURITY DEFINER`;
- `SET search_path = ''` e nomes sempre com esquema (`public.…`);
- `REVOKE` de `PUBLIC, anon, authenticated` e `GRANT EXECUTE` só para `service_role`, como o resto da Aura (CLAUDE.md: só as funções de servidor gravam).

Cada uma faz a mudança **e** grava em `audit_log` na mesma transação: se uma parte falhar, nada fica gravado.

| Função | Substitui em `console-api` | Observação |
|---|---|---|
| `aura_console_wallet_update(p_actor, p_actor_email, p_workspace_id, p_hard_stop)` | `wallet_update` | |
| `aura_console_alert_resolve(p_actor, p_actor_email, p_alert_id)` | `alert_resolve` | Erro `not_found` se o alerta não existe ou já foi resolvido. |
| `aura_console_settings_save(p_actor, p_actor_email, p_settings jsonb)` | `settings_save` | Só aceita as chaves permitidas hoje; a checagem do modelo vai junto. |
| `aura_console_user_upsert(p_actor, p_actor_email, p_user_id, p_email, p_role)` | parte de banco de `user_invite` | O convite por e-mail (Auth) continua na função, **antes**. Se o convite falhar, nada é gravado. |
| `aura_console_user_remove(p_actor, p_actor_email, p_user_id)` | `user_remove` | Recusa remover a si mesmo e recusa remover o **último Dono** (`last_owner`). |
| `aura_console_channel_mark_disconnected(p_actor, p_actor_email, p_channel_id, p_provider_result)` | parte de banco de `channel_disconnect` | Atualiza o canal, fecha os dois alertas e grava o histórico juntos. A chamada à Zernio continua antes, na função. |
| `aura_console_eval_rate(p_actor, p_actor_email, p_result_id, p_rating)` | `eval_rate` | Passa a gravar histórico (`eval_rated`). |
| `aura_console_audit_list(p_limit)` | `audit` | Devolve as entradas já com `target_label`. Só leitura. |

O helper `audit()` em TypeScript continua só para as ações que já gravam pelo banco em outras funções (`aura_grant_credits`, `aura_set_provider_key` etc.). Fica fora da Fase 1 unificar essas.

**Testes de banco** (`tests/db/console_escrita.test.sql`), no padrão de `console.test.sql`:
- para cada função: funciona como `service_role` e grava exatamente 1 linha em `audit_log` com `action`, `actor` e alvo certos;
- `anon` e `authenticated` recebem `insufficient_privilege`;
- erro no meio (alerta inexistente, último Dono, papel inválido) **não deixa** linha de histórico nem mudança parcial;
- `aura_console_user_remove` recusa o último Dono.

---

## 6. Papéis conferidos em um lugar só (servidor)

Em `console-api`, sai o `need()` espalhado pelas ações. Entra uma tabela única num arquivo novo, `supabase/functions/_shared/console-roles.ts`:

```ts
export const ACTION_ROLES: Record<string, Role[]> = {
  // leitura: todos
  me: ALL, overview: ALL, workspaces: ALL, workspace: ALL, ...
  // escrita
  channel_check: WRITE, channel_disconnect: OWNER, grant_credits: WRITE, wallet_update: WRITE,
  package_save: OWNER, app_create: OWNER, app_update: OWNER, app_rotate_key: OWNER, app_retry: WRITE,
  provider_set_key: OWNER, provider_update: OWNER, provider_test: WRITE, alert_resolve: WRITE,
  settings_save: OWNER, user_invite: OWNER, user_remove: OWNER, eval_start: WRITE, eval_rate: WRITE,
  channel_templates_create: WRITE, turns_view: WRITE,
};
export function allowed(action: string, role: Role): boolean
```

`handle()` chama `allowed()` antes do `switch`. Ação fora da tabela dá 400 "Ação inválida". O comportamento de hoje fica igual, só que num lugar só.

**D7 (texto da IA ao paciente):**
- `workspace` deixa de devolver `sent_text` e `error` das respostas automáticas. Devolve só resultado, ações, modelo, horário e tempo.
- A ação nova `turns_view` (Dono e Operador) devolve os textos e grava `turns_viewed` no histórico, com a empresa e a quantidade de respostas vistas.
- Na tela, o cartão "Atendimento automático" mostra a lista sem texto e o botão **Ver mensagens** (Dono e Operador), que carrega os textos. O papel Leitura não vê o botão.

**Testes unitários** (`tests/unit/console-roles.test.ts`):
- toda ação usada em `console-api` está na tabela (o teste lê o arquivo e compara os `case '…'`);
- Leitura: só ações de leitura;
- Operador: nenhuma ação de Dono;
- `turns_view` fora para Leitura;
- ação desconhecida → recusada.

---

## 7. Ajustes pequenos que entram junto
- Tabela "Saldo por empresa" (Créditos) dentro de `overflow-x-auto` (D1: consulta no celular).
- `tabular-nums` nas colunas de números (Empresas, Créditos, Preços) e nos números grandes (`BrandStat`, saldo).
- Eixo do gráfico em `US$ 0,00` (usar `usd()` no `tickFormatter`).
- Selo de Alertas no menu: vermelho se houver crítico, amarelo se só houver atenção, e sem contar "Informação". Exige `alerts_attention` em `aura_console_overview`. Como a migração não pode alterar a antiga, a função é recriada (`CREATE OR REPLACE`) na migração nova, devolvendo também o campo novo.
- Remover o código sem efeito em `CreditsPage.tsx:46`.

---

## 8. Ordem de trabalho e pacotes de mudança

1. **Banco:** migração e testes de banco (item 5 e o campo `alerts_attention`).
2. **Servidor:** `console-roles.ts`, `console-api` usando as funções novas, `turns_view` e `audit` com rótulo, mais os testes unitários.
3. **Console, base:** `QueryState`, `ConfirmDialog`, `ConsoleError.status` e `AuthContext` offline.
4. **Console, telas:** estados, confirmações, formulários, histórico e ajustes, tela por tela.
5. **Conferência** (item 9).

Tudo num só ramo e num só pull request ("Console: estados, confirmações e histórico seguro"). A migração e a função vão juntas, porque a `console-api` nova depende das funções novas.

---

## 9. Pronto quando

- [ ] Nenhuma tela mostra "Carregando…" em texto. Todas têm esqueleto, erro com **Tentar de novo**, vazio com ação e aviso de sem permissão.
- [ ] Com a rede cortada (DevTools → Offline), cada tela mostra o erro e volta ao clicar em **Tentar de novo** com a rede de volta.
- [ ] Nenhum `window.confirm` no código (`grep -rn "confirm(" console/src` vazio).
- [ ] Desconectar o número só ativa depois de digitar os 4 últimos dígitos.
- [ ] Clique duplo em qualquer botão de salvar manda **um** pedido (conferido na aba Rede).
- [ ] O Histórico mostra "Desconectou o número · (11) 9…-0668 · Clínica X" e nenhum UUID solto.
- [ ] Com o papel Leitura, não aparece texto de mensagem ao paciente, e a resposta da `workspace` não traz `sent_text` (conferido na aba Rede).
- [ ] Nenhuma cor em hex nova; os hex da Avaliação ficam para a Fase 2, como planejado.
- [ ] Conferido no navegador em 1280 px e 360 px: Visão geral, Empresas, Detalhe, Alertas e Configurações, incluindo vazio e erro, com o console do navegador sem erros.
- [ ] Rodam e passam:
  - `npm test`
  - `npm run typecheck`
  - `npm run check:functions` (incluir `console-api/index.ts` no script; hoje ele não confere essa função)
  - `DATABASE_URL=… npm run test:db`
  - `cd console && npm run typecheck && npm test && npm run build`

  O Console não tem lint configurado: veja a pergunta P1 abaixo.

---

## 10. Riscos e cuidados

- **O Aura-Homolog atende a clínica real.** A migração e a `console-api` só sobem fora do horário de 8h às 20h, e só depois de "envie". O Console no Vercel pode subir junto, porque sem a função nova ele quebraria nas ações alteradas. Por isso, primeiro sobe o banco, depois a função, depois o Console, todos na mesma janela.
- **Esconder `sent_text` muda o que a `workspace` devolve.** Só o Console usa essa ação; os produtos usam a função `api`, que não muda.
- **"Último Dono"** passa a ser recusado. Se hoje só existe um Dono, ele não consegue se remover, o que já era verdade.
- **`CREATE OR REPLACE` de `aura_console_overview`** numa migração nova não altera a migração antiga; é a forma permitida pela regra.

## 11. Perguntas abertas (pequenas)

- **P1.** O Console não tem ESLint. Coloco um lint mínimo (`eslint` + regras de React Hooks) nesta fase, ou fica para depois? **Recomendação:** colocar agora, com poucas regras, para a etapa "implemente" ter lint de verdade.
- **P2.** Na confirmação de "Nova chave", vale pedir para digitar o nome da aplicação, como no número? **Recomendação:** não. Trocar a chave é recuperável (é só atualizar o segredo do produto), e o texto já avisa.
