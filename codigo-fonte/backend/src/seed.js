// Cria dados FICTÍCIOS de demonstração (rode uma vez, com o banco recém-criado: npm run seed)
// Nomes, CPFs e telefones das pessoas são inventados, apenas para a apresentação.
// O endereço da Biblioteca Aureliano Leite é o real (site da Prefeitura de São Paulo).
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query } = require('./db');

async function usuario(id_biblioteca, nome, login, senha, perfil, dados = {}, permissoes = [], situacao = 'ATIVO', trocaSenha = false) {
  const existe = await query('SELECT id_usuario FROM usuario WHERE login = ?', [login]);
  if (existe.length) { console.log(`- usuário ${login} já existe`); return existe[0].id_usuario; }
  const hash = await bcrypt.hash(senha, 10);
  const r = await query(
    `INSERT INTO usuario (id_biblioteca, nome, login, cpf, matricula, telefone, senha_hash, perfil, situacao, troca_senha)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id_biblioteca, nome, login, dados.cpf || null, dados.matricula || null, dados.telefone || null, hash, perfil, situacao, trocaSenha]);
  for (const p of permissoes) {
    await query('INSERT INTO permissao_usuario (id_usuario, codigo_permissao, concedida_por) VALUES (?, ?, ?)', [r.insertId, p, r.insertId]);
  }
  console.log(`+ usuário ${login} criado (senha: ${senha})`);
  return r.insertId;
}

async function biblioteca(nome, endereco) {
  const existe = await query('SELECT id_biblioteca FROM biblioteca WHERE nome = ?', [nome]);
  await query('UPDATE biblioteca SET endereco = ? WHERE id_biblioteca = ?', [endereco, existe[0].id_biblioteca]);
  return existe[0].id_biblioteca;
}

async function main() {
  const b = await query("SELECT id_biblioteca FROM biblioteca WHERE nome = 'Biblioteca Aureliano Leite'");
  if (!b.length) throw new Error('Biblioteca Aureliano Leite não encontrada. Rode antes o script database/sga_bal_mysql.sql.');

  // Dados da unidade (cadastro da Prefeitura de São Paulo – endereço real da biblioteca)
  const idBib = await biblioteca('Biblioteca Aureliano Leite', 'Rua Otto Shubart, 196 – Parque São Lucas – São Paulo/SP – CEP 03238-030');

  // Usuários (2 níveis de acesso na biblioteca: Gestor Local e Funcionário; mais o Estoque Central)
  const idGestor = await usuario(idBib, 'Gestor da Biblioteca Aureliano Leite', 'gestor.aureliano', 'Gestor@2026', 'GESTOR_LOCAL',
    { cpf: '52601815906', matricula: '10450', telefone: '18997001020' });
  await usuario(null, 'Responsável do Estoque Central', 'estoque.central', 'Central@2026', 'ESTOQUE_CENTRAL',
    { cpf: '08301661305', matricula: '10020', telefone: '1832210000' });
  const todas = ['VER_LINHA_DO_TEMPO', 'DAR_BAIXA', 'REGISTRAR_SAIDA', 'CONSULTAR_ESTOQUE'];
  await usuario(idBib, 'Maria Souza', 'maria.souza', 'Maria@2026', 'FUNCIONARIO', { cpf: '18609139034', matricula: '20311', telefone: '18996112233' }, todas);
  await usuario(idBib, 'João Pereira', 'joao.pereira', 'Joao@2026', 'FUNCIONARIO', { cpf: '99603082430', matricula: '20345', telefone: '18996223344' }, ['VER_LINHA_DO_TEMPO', 'DAR_BAIXA']);
  await usuario(idBib, 'Ana Lima', 'ana.lima', 'Analima@2026', 'FUNCIONARIO', { cpf: '62819482112', matricula: '20402', telefone: '18996334455' }, ['REGISTRAR_SAIDA', 'CONSULTAR_ESTOQUE']);
  await usuario(idBib, 'Carlos Mendes', 'carlos.mendes', 'Carlos@2026', 'FUNCIONARIO', { cpf: '99351819019', matricula: '20418', telefone: '1832221041' }, ['CONSULTAR_ESTOQUE'], 'BLOQUEADO');
  await usuario(idBib, 'Fernanda Rocha', 'fernanda.rocha', 'Fernanda@2026', 'FUNCIONARIO', { cpf: '93786579741', matricula: '20120' }, ['VER_LINHA_DO_TEMPO'], 'INATIVO');
  await usuario(idBib, 'Pedro Alves', 'pedro.alves', 'Pedro@2026', 'FUNCIONARIO', { cpf: '54323194897', matricula: '20455', telefone: '18996445566' }, ['VER_LINHA_DO_TEMPO', 'CONSULTAR_ESTOQUE'], 'ATIVO', true);

  // Produtos de copa e papelaria com saldo inicial da implantação (0 = sem saldo, pode ser excluído)
  const produtos = [
    ['Papel sulfite A4', 'PAPELARIA', 'Resma', 12],
    ['Caneta esferográfica azul', 'PAPELARIA', 'Unidade', 16],
    ['Caneta esferográfica preta', 'PAPELARIA', 'Unidade', 20],
    ['Grampeador', 'PAPELARIA', 'Unidade', 4],
    ['Grampo 26/6', 'PAPELARIA', 'Caixa', 9],
    ['Clipe nº 2', 'PAPELARIA', 'Caixa', 7],
    ['Envelope pardo A4', 'PAPELARIA', 'Pacote', 3],
    ['Pasta suspensa', 'PAPELARIA', 'Unidade', 0],
    ['Café em pó 500 g', 'COPA', 'Pacote', 4],
    ['Copo descartável 200 ml', 'COPA', 'Pacote', 3],
    ['Açúcar refinado 1 kg', 'COPA', 'Pacote', 6],
    ['Filtro de papel 103', 'COPA', 'Caixa', 0],
    ['Guardanapo de papel', 'COPA', 'Pacote', 10],
    ['Detergente neutro 500 ml', 'COPA', 'Frasco', 5],
  ];
  for (const [descricao, categoria, unidade, saldo] of produtos) {
    const existe = await query('SELECT id_produto_local FROM produto_local WHERE id_biblioteca = ? AND descricao = ?', [idBib, descricao]);
    if (existe.length) continue;
    const r = await query('INSERT INTO produto_local (id_biblioteca, descricao, categoria, unidade_medida) VALUES (?, ?, ?, ?)',
      [idBib, descricao, categoria, unidade]);
    if (saldo > 0) {
      await query(
        `INSERT INTO movimentacao_local (id_biblioteca, id_produto_local, tipo, quantidade, id_usuario, justificativa)
         VALUES (?, ?, 'AJUSTE', ?, ?, 'Saldo inicial da implantação')`, [idBib, r.insertId, saldo, idGestor]);
    }
    console.log(`+ produto ${descricao} (saldo inicial ${saldo})`);
  }
  // Um produto inativo, para mostrar o filtro "Mostrar inativos"
  const inat = await query("SELECT id_produto_local FROM produto_local WHERE id_biblioteca = ? AND descricao = 'Caneta esferográfica preta'", [idBib]);
  if (inat.length) await query("UPDATE produto_local SET situacao = 'INATIVO' WHERE id_produto_local = ?", [inat[0].id_produto_local]);
  console.log('\nPronto! Dados fictícios de demonstração criados.');
}

main().catch((e) => { console.error('Erro:', e.message); process.exitCode = 1; }).finally(() => pool.end());
