# Modernização de UX/CX — Console da Aura IA

Avaliação escrita em 05/12/2026. Só leitura: nada foi implementado. Decisões da seção 4 fechadas no mesmo dia.

**O que foi avaliado:** o Console da Aura IA (`console/`, Vite + React + Tailwind + Radix/shadcn + Lucide), a função `console-api` que ele chama e as migrações e testes de banco que a sustentam. O Console é usado pela equipe da Kynovia, não pelas clínicas.

**Fora desta avaliação:** o sistema da clínica (repositório `kynoviabr/CLINICAS-DE-ESTETICA`). O usuário pediu para atuar só no Aura IA. Por isso não foram avaliados os padrões que só existem lá: agenda, anamnese, prontuário, fotos e LGPD do paciente.

**Como foi feito:** leitura do código das 11 telas, dos componentes, de `lib/`, de `console-api/index.ts` e das migrações. **O Console não foi aberto no navegador:** o único ambiente é o Aura-Homolog, que atende uma clínica real, e entrar nele exigiria a senha de alguém da equipe. Por isso, medidas visuais (como os 360 px) foram deduzidas do código e precisam ser conferidas no navegador na etapa "implemente".

---

## 1. O que está bom e fica

- **Base visual pronta e com tokens.** `index.css` define as cores em HSL semântico (`--success`, `--danger-bg`, `--warning`…). Os hex que aparecem lá são só comentários. Já existem `shadow-card`, `glass`, `gradient-hero` e uma regra para "reduzir movimento" (`index.css:254`).
- **Superfície sólida no conteúdo.** Os cartões usam `bg-card` + `shadow-card`. O gradiente só aparece no login e na tela de nova senha. Isso já segue a direção visual.
- **Situação sempre com texto.** O `StatusPill` combina cor, ponto e palavra ("Funcionando", "Desconectado"). Os alertas têm ícone + cor + rótulo ("Crítico"). Ninguém depende só da cor.
- **Textos em português simples e úteis.** As descrições de página explicam para que serve cada tela. As confirmações dizem o que acontece ("A chave atual para de funcionar na hora").
- **Formatos certos.** `lib/format.ts` usa datas `dd/MM/yyyy HH:mm`, relógio de 24 h, `R$` via `toLocaleString('pt-BR')`, telefone `(11) 95021-0668` e "há 5 min".
- **Papéis claros.** Dono, Operador e Leitura (`AuthContext.can`) controlam o que aparece. **A regra de verdade fica no servidor:** `console-api` chama `need(me, …)` antes de cada escrita, e o banco está fechado ao público (RLS sem políticas, `REVOKE` de `anon`/`authenticated`). Esconder o botão é só conforto.
- **Segredos tratados com cuidado.** As chaves de IA ficam criptografadas, e na tela só aparece o final delas (`key_hint`). As chaves novas aparecem uma única vez (`SecretReveal`), com botão de copiar. A URL e a chave publicável vêm de variáveis de ambiente.
- **Histórico de alterações.** Quase toda ação de escrita grava em `audit_log`, e a aba Configurações → Histórico mostra os registros.
- **Atualização sem desperdício.** As listas se atualizam a cada 60 s com o React Query, que por padrão não atualiza com a aba escondida. O selo do menu e a Visão geral usam a mesma função do banco (`aura_console_overview`).
- **Filtros no endereço.** Em Empresas, `?situacao=` e `?produto=` ficam na URL. Os blocos de problema da Visão geral levam direto para a lista já filtrada.
- **Telas carregadas sob demanda** (`lazy`), e o menu lateral no celular vira uma gaveta com o botão "Abrir menu".
- **A IA aparece de forma transparente** no detalhe da empresa: cada resposta automática mostra o resultado ("Respondeu", "Passou para a equipe"), as ações ("agendou", "chamou a equipe"), o modelo usado e o tempo de resposta.

---

## 2. Problemas encontrados, tela por tela

Legenda: **[P1]** bloqueia ou confunde; **[P2]** atrapalha; **[P3]** acabamento.

### Em todas as telas
- **[P1] Sem estado de erro.** Nenhuma tela trata `isError`. Na Visão geral (`OverviewPage.tsx:35`), no Detalhe da empresa (`:96`) e em Provedores (`:28`), a condição é `isLoading || !data`. Se a chamada falhar, a tela fica em "Carregando…" para sempre, sem mensagem e sem "Tentar de novo".
- **[P1] A falha de rede vira "sem acesso".** Em `AuthContext.tsx:36`, qualquer erro ao buscar `me` (rede, função fora do ar) cai em `denied`. A pessoa vê a tela de login com a mensagem de erro e o botão "Entrar com outra conta", como se não tivesse permissão.
- **[P2] Carregamento só em texto.** Tudo mostra "Carregando…" ou um ícone girando. O componente `ui/skeleton.tsx` existe, mas nenhuma tela o usa.
- **[P2] Vazios sem ação.** Exemplos: "Nenhuma empresa encontrada." (com filtro ativo e sem botão "Limpar filtros"), "Nenhum pacote cadastrado ainda." (sem botão "Novo pacote") e "Nenhuma prova ainda.". Só o de Alertas está bem resolvido ("Tudo funcionando").
- **[P2] "Sem permissão" não existe como estado.** Quem tem o papel Leitura vê formulários desabilitados sem explicação (Configurações → Parâmetros, o interruptor de crédito). Entrar numa tela que não pode usar também não gera aviso.
- **[P2] Confirmações com `window.confirm`.** Há três: desconectar número, gerar nova chave e remover pessoa. São feias, não seguem o tema e não deixam destacar o risco. O componente `ui/alert-dialog.tsx` existe e não é usado.
- **[P3] Números sem `tabular-nums`.** Nenhum uso no código. Valores em colunas (créditos, US$) "dançam" ao atualizar.
- **[P3] Componentes duplicados ou ignorados:**
  - `ui/table.tsx` existe, mas todas as tabelas são `<table>` escritas à mão;
  - `ui/tabs.tsx` existe, mas Alertas, Avaliação e o diálogo de créditos fazem as próprias pílulas com `<button>`;
  - Configurações usa `<select>` nativo em vez de `ui/select`;
  - `ui/dropdown-menu.tsx` não é usado.

### Barra superior e menu (`Layout.tsx`)
- **[P2] O selo de Alertas é sempre vermelho** (`:49`). O padrão pede vermelho para crítico e amarelo para o resto. Hoje um alerta "Informação" pinta o menu de vermelho.
- **[P2] O selo conta alertas de "Informação".** O sino deveria mostrar só o que exige ação.
- **[P3] O selo é caro.** Ele chama a Visão geral inteira (com uso de 30 dias e lista de alertas) a cada 60 s só para ler dois números. Vale ter uma ação leve (`alerts_count`) que use a mesma função do banco.
- **[P3] Não existe sino no topo.** No computador, a contagem só aparece dentro do menu lateral. No celular, ela fica escondida na gaveta: a barra de 60 px mostra só a marca e o botão do menu. A barra cabe em 360 px (marca + 1 botão), mas não leva a informação mais importante.
- **[P3] Sem busca global.** Não há ⌘K e `cmdk` não está instalado. Para achar uma empresa é preciso abrir Empresas e digitar.

### Visão geral (`OverviewPage.tsx`)
- **[P1] Erro = carregando para sempre** (veja "Em todas as telas").
- **[P2] Sem esqueleto:** os 8 blocos e o gráfico aparecem de uma vez, depois de um texto solto.
- **[P2] Sem "Primeiros passos".** Num Console novo (sem chave de IA, sem aplicação, sem pacote, sozinho na equipe), a tela mostra zeros e "Sem chave", sem dizer por onde começar nem quem pode fazer cada passo.
- **[P3] Os blocos de problema sobem ao passar o mouse** (`hover:-translate-y-0.5`). A regra de "reduzir movimento" do CSS só zera a duração da transição, então o salto acontece sem animação. Fica aceitável, mas o efeito não acrescenta nada.
- **[P3] Gráfico em US$ com eixo `$0.00`** (`UsageChart.tsx:14`): ponto decimal em inglês, enquanto o resto usa `US$ 0,00`.

### Empresas e números (`WorkspacesPage.tsx`)
- **[P2] Sem ordenação.** Não dá para ordenar por custo, mensagens ou créditos. Quando existir, a ordenação deve ficar na URL.
- **[P2] Cabeçalho da tabela não fica fixo** (nenhum `sticky` no código).
- **[P2] Sem paginação.** A função `aura_console_workspaces` traz tudo e o filtro roda no navegador. Com poucas dezenas de empresas, tudo bem. Passando de umas 200, será preciso paginar e ordenar no banco (decisão D5).
- **[P2] A busca não vai para a URL.** Os filtros vão, mas o termo digitado se perde ao voltar do detalhe.
- **[P3] Sem menu ⋯ por linha.** As ações (verificar, adicionar créditos) só existem dentro do detalhe.
- **[P3] Vazio com filtro** não oferece "Limpar filtros".

### Detalhe da empresa (`WorkspaceDetailPage.tsx`)
- **[P1] Desconectar o número usa `confirm()` do navegador** (`:81`). É a ação mais destrutiva do Console: a clínica para de receber mensagens na hora. Ela pede uma janela própria, em vermelho, com o nome da empresa e o número.
- **[P1] Erro = carregando para sempre.** Uma empresa que não existe (404) também cai nesse caso: a função devolve "Empresa não encontrada", mas a tela não mostra.
- **[P2] Diálogo "Adicionar créditos":**
  - os rótulos não estão ligados aos campos (`<Label>` sem `htmlFor`);
  - os campos obrigatórios não são marcados;
  - um valor inválido (como "abc") só aparece como erro no aviso que some;
  - o tipo "Ajuste (+ ou −)" não explica como digitar um valor negativo.
- **[P2] O interruptor "Parar a IA quando o crédito acabar"** não trava enquanto salva e não confirma. Dois cliques rápidos mandam duas mudanças, e se a gravação falhar o interruptor volta sem dizer por quê.
- **[P2] Texto de mensagem real visível para o papel Leitura.** O "Atendimento automático" mostra o texto que a IA mandou ao paciente (`sent_text`). É dado de conversa de clínica. Quem pode ver isso é uma decisão (D7), e hoje ninguém registra quem viu.
- **[P2] "IA ou pessoa":** o Console só mostra as respostas da IA. Não dá para ver, numa conversa, onde a pessoa da clínica assumiu. "Equipe chamada" aparece, mas não se a equipe respondeu.
- **[P3] Muitos cartões empilhados** (WhatsApp, Créditos, Uso, Atendimento, Modelos, Alertas). No celular vira uma rolagem longa. Abas em pílula ajudariam: Resumo · Atendimento · Créditos · Mais ▾ (Modelos, Alertas).
- **[P3] Rótulo `id no produto:`** é um termo técnico no cabeçalho.

### Aplicações (`AppsPage.tsx`)
- **[P2] "Nova chave" usa `confirm()`** e fica ao lado de "Editar" com o mesmo peso visual. Ela deveria ir para um menu ⋯, separada e confirmada em janela.
- **[P2] Formulário da aplicação:**
  - não valida o formato do identificador nem da URL antes de enviar;
  - o erro só aparece em aviso flutuante;
  - os rótulos não estão ligados aos campos.
- **[P2] Sem estado vazio e sem erro.** Se não houver aplicações, a grade fica em branco.
- **[P3] "Ver avisos" mostra o tipo técnico** (`message.received`) em vez de um nome amigável.

### Provedores de IA (`ProvidersPage.tsx`)
- **[P2] Os botões "Salvar" de saldo e de limite** não travam enquanto salvam (risco de duplo envio) e aceitam texto que vira `NaN`.
- **[P2] Desligar um provedor que está em uso** (o copiloto ou o automático apontam para ele) não avisa do efeito.
- **[P3] "Recarregar no site"** é um `<a>` com um botão dentro: dois elementos clicáveis um dentro do outro, o que é ruim para teclado e leitor de tela.

### Avaliação de IA (`EvalPage.tsx`)
- **[P2] Cores em hex** para imitar o WhatsApp (`#efeae2`, `#d9fdd3`, `bg-white`). Isso quebra a regra "só tokens" e não funcionaria num tema escuro.
- **[P2] Emojis 👍/👎 em texto** misturados com os ícones Lucide dos botões.
- **[P3] Quatro números lado a lado** (`grid-cols-4`) apertam no celular.
- **[P3] O seletor de provas** são pílulas soltas que crescem sem limite. Com 30 provas vira um muro; deveriam ir para um menu suspenso.

### Créditos e pacotes (`CreditsPage.tsx`)
- **[P2] A tabela "Saldo por empresa" não tem `overflow-x-auto`** e estoura no celular.
- **[P2] Diálogo de pacote:** sem validação perto do campo, e o preço aceita "abc".
- **[P3] Resto de código sem efeito** (`margin ? '' : ''`, linha 46).
- **[P3] Sem esqueleto e sem erro;** com o erro de leitura dos pacotes, a tela parece vazia.

### Alertas (`AlertsPage.tsx`)
- **[P2] "Marcar resolvido" não confirma e não trava.** Um clique duplo manda dois pedidos, e a linha não mostra que está processando.
- **[P3] As abas** são botões feitos à mão em vez de `ui/tabs`.

### Configurações (`SettingsPage.tsx`)
- **[P1] O Histórico não reconhece a ação "channel_disconnected"** (falta em `ACTION_LABEL`). A ação mais grave aparece com o nome técnico, e o alvo é um UUID cru. Para auditoria, o Histórico deveria dizer "Desconectou (11) 95021-0668 de Clínica X".
- **[P2] Remover pessoa usa `confirm()`.**
- **[P2] Parâmetros:**
  - não há aviso de "alterações não salvas";
  - os números aceitam texto livre;
  - o papel Leitura vê campos cinza sem saber por quê.
- **[P2] Sem estado de carregamento nem de erro** na Equipe e no Histórico.
- **[P3] "E-mails que recebem alertas"** diz que o envio "entra na próxima etapa". É honesto, mas o campo existe sem funcionar.

### Login e nova senha (`LoginPage.tsx`, `NewPasswordPage.tsx`)
- **[P2] "Esqueci a senha" ignora erros** e não trava (`:27`): sempre diz "Enviamos o link", mesmo quando falha.
- **[P2] Nova senha não trava o botão.** O duplo envio é possível, e a regra "pelo menos 10 caracteres" só aparece depois de clicar.
- **[P3] Cartão sólido sobre o gradiente.** O padrão pede vidro nas telas de entrada; hoje o cartão é sólido (`bg-card`). É detalhe.

### Banco e servidor (regras técnicas)
- **[P2] Escrita + histórico não são atômicos.** Várias ações gravam direto na tabela e depois chamam `audit()` em separado: `wallet_update`, `alert_resolve`, `user_invite`, `user_remove`, `settings_save`, `eval_rate`, `channel_disconnect`. Se a segunda parte falhar, a mudança fica sem registro. `eval_rate` nem grava histórico.
- **[P2] `search_path = public, pg_temp`** nas funções `SECURITY DEFINER`, e não vazio (`''`) como pede o padrão. Não é uma falha hoje, porque as funções só executam para `service_role`. Mas o padrão é mais seguro (decisão D6).
- **[P2] Testes de papel só no código da função.** Como o banco só aceita `service_role`, os testes de banco (`tests/db/console.test.sql`) conferem `anon` e não "papel errado". Os papéis Dono/Operador/Leitura só são conferidos em `console-api`, que não tem teste de papel por ação. Hoje só existe `desconectar.test.ts`.
- **OK:** migrações versionadas e com datas; nada sensível no `localStorage` (só a sessão do Supabase, que é o padrão); nenhum segredo no código.
- **Não se aplica aqui:** `tenant_id`/`clinica_id`. O Console é da Kynovia e vê todas as empresas de propósito. O isolamento entre empresas vale na função `api` (chave por aplicação + `external_id`), que está fora desta avaliação de tela.

---

## 3. Plano em três fases

### Fase 1 — antes de abrir o Console para mais gente da equipe
1. **Estados em todas as telas:**
   - um componente `QueryState` (esqueleto → erro com "Tentar de novo" → vazio com ação) aplicado nas 9 telas;
   - corrigir `isLoading || !data` para tratar `isError`.
2. **Separar "sem acesso" de "falha de conexão"** no `AuthContext`: erro 403 vai para "sem acesso"; qualquer outro erro mostra "Não conseguimos falar com o servidor" e "Tentar de novo".
3. **Janela de confirmação única** (`ConfirmDialog` sobre `ui/alert-dialog`) no lugar dos três `confirm()`. Para desconectar o número: título em vermelho, nome da empresa e número, e o botão "Desconectar" só ativo depois de digitar os 4 últimos dígitos (decisão D3).
4. **Formulários seguros:**
   - rótulos ligados aos campos e obrigatórios marcados com `*`;
   - erro embaixo do campo;
   - todos os botões travados enquanto salvam (inclui os interruptores, o "Marcar resolvido", nova senha e "esqueci a senha");
   - números validados antes de enviar.
5. **Histórico legível:** rótulo para `channel_disconnected` e nomes no lugar de UUIDs (empresa, número, pacote).
6. **Escrita + histórico na mesma transação** para as 7 ações listadas, via funções `aura_console_*` no banco (migração nova, sem mexer nas antigas). Também testes de papel por ação em `console-api` (Dono, Operador, Leitura).
7. **Tabela de créditos com rolagem lateral** no celular. **Conferir no navegador** a barra em 360 px, as telas vazias e com erro, e o console do navegador.

### Fase 2 — logo depois
1. **Sino de avisos no topo:**
   - mostra só os alertas críticos e de atenção, sem "Informação";
   - selo vermelho se houver crítico, amarelo se só houver atenção;
   - uma ação leve `alerts_count` usando a mesma função da Visão geral;
   - no celular, fica na barra de 60 px ao lado do menu.
2. **Busca global ⌘K / Ctrl+K** com `cmdk`: empresas (nome e número), aplicações e telas. Respeita o papel: Leitura não vê ações. No celular vira uma lupa na barra.
3. **Tabelas no padrão:**
   - usar `ui/table` com cabeçalho fixo;
   - ordenação na URL (`?ordem=custo-desc`);
   - menu ⋯ na linha (Abrir, Verificar agora, Adicionar créditos | separado: Desconectar);
   - busca também na URL.
4. **Primeiros passos na Visão geral:** cartão com barra de progresso e 4 passos:
   - cadastrar uma chave de IA (Dono);
   - criar a primeira aplicação (Dono);
   - criar um pacote de créditos (Dono);
   - convidar a equipe (Dono).

   Cada passo diz quem pode fazê-lo, e o cartão some quando tudo estiver feito.
5. **Detalhe da empresa em abas em pílula:** Resumo · Atendimento · Créditos · Mais ▾.
6. **Tokens no lugar de hex** na Avaliação (`--chat-bg`, `--chat-out`, `--chat-in`) e ícones no lugar dos emojis.

### Fase 3 — evolução
1. **Indicador de boas notícias**, separado do sino:
   - conta o que é novo desde a última abertura: empresa conectou número, créditos vendidos, prova de IA terminou, alerta resolvido sozinho;
   - o "visto por último" fica numa tabela `console_seen (user_id, seen_at)`;
   - atualiza a cada 60 s com a aba visível, pronto para trocar por Realtime;
   - ao abrir, mostra o resumo do dia e os 5 últimos itens.

   No Console não existe "clínica" no sentido do padrão, por isso a chave é só a pessoa (decisão D4).
2. **Linha do tempo "IA ou pessoa"** no Atendimento: cada mensagem marcada como IA, Copiloto (sugerida e enviada por pessoa) ou Pessoa, com o ponto em que a equipe assumiu.
3. **Paginação e ordenação no banco** em Empresas e Alertas, quando passar de cerca de 200 linhas. Paginação única: "1–50 de 230".
4. **Vidro nas camadas que flutuam** (menu no celular, janelas, menus suspensos, avisos) e nas telas de entrada, usando as classes `glass` que já existem.
5. **`search_path` vazio** nas funções novas e, se aprovado, numa migração que recria as antigas (D6).
6. **`tabular-nums`** em todos os números grandes e colunas de valores; trocar `shadow-stripe-sm` por `shadow-card` no `BrandStat`.

---

## 4. Decisões

**Situação: todas fechadas em 05/12/2026.** O usuário aceitou todas as recomendações ("Aceitar todas"). A coluna "Decidido" vale como regra para as próximas etapas.

| # | Decisão | Decidido |
|---|---|---|
| D1 | O Console precisa funcionar bem no celular, ou o celular é só para consulta? | **Só consulta e emergência** (ver alertas, verificar número, desconectar). Tabelas com rolagem lateral; sem esforço de layout próprio para Créditos e Avaliação. |
| D2 | O que o sino mostra? | **Só alertas Crítico e Atenção que estejam abertos.** "Informação" fica só na tela de Alertas. |
| D3 | Desconectar o número pede mais que um "Confirmar"? | **Sim: digitar os 4 últimos dígitos do número.** A ação para a clínica na hora e é rara. |
| D4 | O indicador de boas notícias vale para o Console? | **Sim, na Fase 3, por pessoa** (o Console não tem clínica). Itens: número conectado, créditos vendidos, prova terminada, alerta resolvido sozinho. |
| D5 | Quando paginar no banco? | **Quando passar de 200 empresas ou alertas.** Até lá, a ordenação no navegador (guardada na URL) basta. |
| D6 | Trocar o `search_path` para vazio nas funções antigas? | **Sim, numa migração nova da Fase 3**, com os testes de banco rodando antes e depois. As funções novas já nascem assim. |
| D7 | Quem pode ler o texto das respostas da IA aos pacientes? | **Dono e Operador.** Leitura vê só o resultado (Respondeu, Passou para a equipe), sem o texto. Registrar no Histórico quem abriu o Atendimento de uma empresa. |
| D8 | O Console pode mudar o modo da IA de uma empresa (Desligada, Sugerir, Automático)? | **Não.** Quem escolhe é a clínica, no produto. O Console só mostra. Se for preciso parar a IA de uma empresa em emergência, o caminho é o interruptor de crédito. Uma ação "Pausar IA" (só para o Dono, com histórico) fica fora do plano até ser pedida. |
| D9 | Campo "E-mails que recebem alertas" sem envio | **Esconder até o envio existir**, ou trocar o texto para "Em breve". Campo que não faz nada confunde. |
