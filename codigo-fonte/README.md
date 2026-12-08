# SGA-BAL – Módulo de Estoque Local (copa e papelaria)

Sistema completo da ERS SGA-BAL – versão final (Grupo 1).

- **Login** (RF01): seleção da biblioteca, senha com hash (bcrypt), bloqueio após tentativas inválidas e troca obrigatória da senha no primeiro acesso.
- **Tela inicial (Home)** conforme o perfil, com indicadores e alertas (saldo baixo, resposta atrasada, problema relatado, ocorrência respondida).
- **Funções básicas**
  - **RF_B1** – Contas e permissões dos funcionários (RF02).
  - **RF_B2** – Produtos locais de copa e papelaria e saldo inicial da implantação (RF03).
  - **RF_B3** – Cadastro de bibliotecas ("Minha biblioteca").
- **Funções fundamentais**
  - **RF_F1** – Solicitação de pedidos pelo Gestor Local: novo pedido item a item, protocolo, prazo de resposta em dias úteis, lembrete quando atrasado, alterar/cancelar até "Preparando pedido", fechamento com associação aos produtos locais e geração do código do pedido (RF04, RF07, RF08, RF19).
  - **RF_F2** – Atendimento pelo Estoque Central, somente pelo canal: resposta item por item, cálculo automático da situação (total, parcial, não atendido) e atualização da linha do tempo (RF05, RF06, RF09).
  - **RF_F3** – Recebimento: linha do tempo para funcionários autorizados, baixa com conferência única, botão "Confirmar recebimento" e "Relatar problema no pedido"; ocorrências pelo canal com número OC e pedido de reposição (RF10 a RF16).
  - **RF_F4** – Gestão do estoque local: saídas, ajustes de saldo com justificativa, histórico e auditoria (RF17, RF18).
- **Cadeado (RN19)**: com o recebimento confirmado, sem ocorrência pendente e com eventual problema relatado já tratado, o sistema encerra o PED-EC e coloca o cadeado 🔒 "Reservado para auditoria". Gestor e funcionários só consultam. A auditoria e o desbloqueio são feitos pelo sistema interno da Prefeitura, fora deste módulo.
- **Funções de saída**: acompanhamento e histórico de pedidos com filtros (RF_S1 a RF_S3), movimentações (RF_S4), ocorrências (RF_S5) e relatório de consumo e movimentação (RF_S6).

## O que precisa estar instalado

- **Node.js 18 ou superior** (https://nodejs.org)
- **MySQL 8.0.16 ou superior** (com o MySQL Workbench, de preferência)

## Passo a passo para rodar

### 1. Criar o banco de dados
No MySQL Workbench: **File > Open SQL Script** > escolha `database/sga_bal_mysql.sql` > clique no raio (⚡) para executar.
Ou no terminal: `mysql -u root -p < database/sga_bal_mysql.sql`

### 2. Backend (API)
```bash
cd backend
copy .env.example .env        # no Windows  (no Mac/Linux: cp .env.example .env)
```
Abra o arquivo `.env` e coloque a senha do seu MySQL em `DB_PASSWORD=`.
```bash
npm install
npm run seed                  # cria os usuários e produtos de demonstração
npm start                     # API em http://localhost:3001
```
Deixe esse terminal aberto.

### 3. Frontend (telas em React)
Em **outro terminal**:
```bash
cd frontend
npm install
npm run dev
```
Abra no navegador: **http://localhost:5173**

## Usuários de demonstração (dados fictícios)

O seed também cria Carlos Mendes (bloqueado), Fernanda Rocha (inativa) e 14 produtos de copa e papelaria. CPFs e telefones das pessoas são inventados; o endereço da biblioteca é o real.


| Perfil | Unidade na tela de acesso | Login | Senha |
|---|---|---|---|
| Gestor Local | Biblioteca Aureliano Leite | `gestor.aureliano` | `Gestor@2026` |
| Funcionário (todas as permissões) | Biblioteca Aureliano Leite | `maria.souza` | `Maria@2026` |
| Funcionário (linha do tempo e baixa) | Biblioteca Aureliano Leite | `joao.pereira` | `Joao@2026` |
| Funcionário (saídas e estoque) | Biblioteca Aureliano Leite | `ana.lima` | `Analima@2026` |
| Funcionário (1º acesso: troca a senha) | Biblioteca Aureliano Leite | `pedro.alves` | `Pedro@2026` |
| Estoque Central | Estoque Central (canal de pedidos) | `estoque.central` | `Central@2026` |

## Roteiro para testar o sistema completo

1. **Gestor Local** → *Pedidos ao Estoque Central* → **+ Novo pedido** (use "Incluir produtos com saldo baixo" ou digite os itens) → **Enviar pedido**. O sistema gera o protocolo PRT-… e o prazo de resposta.
2. Sair e entrar como **Estoque Central** → *Pedidos aguardando resposta* → abrir o pedido → responder cada item (Sim/Não e quantidade) → **Enviar resposta**.
3. **Gestor Local** → abrir o pedido → **Fechar pedido** (associar cada item a um produto do estoque; é possível cadastrar um novo na hora). O código **PED-EC-…** é gerado.
4. **Estoque Central** → *Pedidos em atendimento* → **Avançar** para "Preparando pedido" e "Pedido a caminho" (e, se quiser, "Pedido entregue").
5. **Funcionário** (maria.souza) → *Linha do tempo e recebimento* → abrir o pedido → preencher a baixa (código do pedido, quem recebeu, entregador, data e hora, quantidades) → marcar **Relatar problema no pedido** se for o caso → **Confirmar recebimento**. As entradas vão para o estoque.
6. **Gestor Local** → abrir o pedido → **Abrir ocorrência** (ou "Analisado – sem ocorrência").
7. **Estoque Central** → *Ocorrências* → responder.  **Gestor Local** → *Ocorrências* → registrar a decisão e encerrar → **Fazer pedido de reposição**, se precisar.
8. **Saídas e movimentações** (funcionário ou gestor): registrar saída; o gestor também faz **ajuste** com justificativa.
9. **Relatórios** e **Histórico e auditoria** (gestor).
10. Com o pedido recebido e a ocorrência encerrada (ou sem problema relatado), o PED-EC aparece com 🔒 "Reservado para auditoria" e não aceita mais nenhuma ação.

Regras que dá para demonstrar: alterar/cancelar só até "Preparando pedido"; o funcionário só vê pedidos já fechados; baixa com código errado é recusada; saída maior que o saldo é recusada; ajuste sem justificativa é recusado; após o prazo (5 dias úteis, tabela `parametro`) o pedido passa para "Resposta atrasada".

### Já tinha rodado a versão anterior?
**Atividade 6:** o banco ganhou os campos `cpf`, `matricula` e `telefone` em `usuario` e o cadeado (`trancado`, `data_trancamento`) em `pedido`. Rode de novo `database/sga_bal_mysql.sql` (ele apaga e recria o banco) e depois `npm run seed`.

Em seguida substitua as pastas `backend/src` e `frontend/src` (mantenha o seu `backend/.env`) e rode `npm start` e `npm run dev`.

## Versão única (opcional)
Para rodar tudo só pela porta 3001, compile o frontend uma vez:
```bash
cd frontend && npm run build
```
Depois, com o backend ligado (`npm start`), acesse **http://localhost:3001**.

## Estrutura
```
database/  script MySQL (14 tabelas, regras e gatilhos)
backend/   Node.js + Express (API REST em /api)
frontend/  React + Vite (telas iguais aos protótipos da ERS)
```
