# SGA-BAL – Sistema de Gestão de Solicitações de Almoxarifado

- **Unoeste EAD – Bacharelado em Engenharia de Software**
- **Disciplina:** Prática em Engenharia de Software I
- **Professora:** Aglaê Pereira Zaupa
- **Instituição atendida:** Biblioteca Aureliano Leite – Rua Otto Shubart, 196 – Parque São Lucas – São Paulo/SP – CEP 03238-030
---

## Grupo 1

| Integrante | RA | Papel |
|---|---|---|
| Rúbio Silva | 9332323810 | Scrum Master |
| Cláudia M. Vilaça de F. Silva | 9332323801 | Integrante da equipe |

---

## Descrição do projeto

O **SGA-BAL** é um módulo de **Estoque Local** feito para ser implantado dentro do sistema da Prefeitura, com a Biblioteca Aureliano Leite como unidade de referência. Ele cuida **somente dos produtos de copa e papelaria**. O módulo:

- controla o **estoque local** da biblioteca: saldo, entradas, saídas e ajustes com justificativa;
- permite ao **Gestor Local** fazer **pedidos ao Estoque Central** por um canal próprio. O Estoque Central responde item por item (atendimento total, parcial ou indisponível) e acompanha o pedido por uma **linha do tempo** (preparando, a caminho, entregue);
- registra o **recebimento da entrega**, com conferência, dados do entregador e relato de problemas. Divergências viram **ocorrências** tratadas pelo canal;
- coloca um **cadeado “Reservado para auditoria”** no pedido encerrado, preservando todo o histórico para a auditoria da Prefeitura;
- tem **dois níveis de acesso** na biblioteca: o Gestor Local e o Funcionário, que recebe as permissões definidas pelo Gestor. O perfil do Estoque Central atua só pelo canal.

**Tecnologias:** Node.js + Express (API REST), React + Vite (telas), MySQL 8 (14 tabelas, restrições e gatilhos), senhas com hash bcrypt e autenticação JWT.

---

## Itens do repositório

| Pasta / arquivo | Conteúdo |
|---|---|
| [`documentacao/ERS_SGA-BAL_Final.pdf`](documentacao/ERS_SGA-BAL_Final.pdf) | ERS final (Especificação de Requisitos de Software), atualizada conforme o sistema implementado |
| [`documentacao/ERS_SGA-BAL_Final.docx`](documentacao/ERS_SGA-BAL_Final.docx) | Mesma ERS em formato Word (editável) |
| [`codigo-fonte/`](codigo-fonte/) | Códigos-fonte do sistema: `backend/` (API Node.js), `frontend/` (React), `database/` (script MySQL) e um README com o passo a passo para executar |
| [`video/SGA-BAL_Demonstracao.mp4`](video/SGA-BAL_Demonstracao.mp4) | Vídeo de demonstração do sistema (9 min) |
| [`video/Roteiro_Video_SGA-BAL.pdf`](video/Roteiro_Video_SGA-BAL.pdf) | Roteiro usado na gravação do vídeo |
| [`declaracao/`](declaracao/) | Declaração de finalização do projeto, assinada e carimbada pela instituição |
| [`fotos-entrega/`](fotos-entrega/) | Fotos da entrega do projeto à Biblioteca Aureliano Leite |

**Vídeo de demonstração (Google Drive):** https://drive.google.com/file/d/1dGk2NiCGfutsyCy6VmrmHGcm-MHzfjaf/view?usp=sharing

---

## Como executar o sistema

Pré-requisitos: **Node.js 18+** e **MySQL 8.0.16+**.

1. Execute `codigo-fonte/database/sga_bal_mysql.sql` no MySQL Workbench.
2. Em `codigo-fonte/backend`, copie `.env.example` para `.env`, informe a senha do MySQL e rode `npm install`, `npm run seed` e `npm start`.
3. Em `codigo-fonte/frontend`, rode `npm install` e `npm run dev` e acesse **http://localhost:5173**.

Os usuários de demonstração (com dados fictícios) e o roteiro de teste completo estão em [`codigo-fonte/README.md`](codigo-fonte/README.md).
