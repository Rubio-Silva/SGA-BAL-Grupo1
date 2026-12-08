import React, { useEffect, useState } from 'react';
import { api, NOME_PERMISSAO, formatarData, mascara, semAcento } from '../api.js';
import { Modal, Erro } from '../components/Layout.jsx';

const SITUACAO = { ATIVO: ['ok', 'Ativo'], BLOQUEADO: ['pa', 'Bloqueado'], INATIVO: ['cz', 'Inativo'] };
const VAZIO = { nome: '', login: '', cpf: '', matricula: '', telefone: '', senha_inicial: '', permissoes: ['VER_LINHA_DO_TEMPO', 'CONSULTAR_ESTOQUE'] };

// RF_B1 - Gerenciar contas e permissões da biblioteca (UC07)
export default function Contas({ irPara, avisar }) {
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState(null);       // {id?, nome, login, cpf, matricula, telefone, senha_inicial, permissoes[]}
  const [senha, setSenha] = useState(null);     // {usuario, nova_senha}
  const [erroModal, setErroModal] = useState('');
  const [f, setF] = useState({ busca: '', situacao: '', permissao: '' });

  const carregar = () => api('/usuarios').then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  // Pesquisa com filtros: nome, login, CPF ou matrícula + situação + permissão
  const termo = semAcento(f.busca);
  const termoDig = termo.replace(/\D/g, '');
  const filtrados = lista.filter((u) =>
    (!termo || semAcento(u.nome).includes(termo) || u.login.includes(termo) ||
      (termoDig && ((u.cpf || '').includes(termoDig) || (u.matricula || '').includes(termoDig)))) &&
    (!f.situacao || u.situacao === f.situacao) &&
    (!f.permissao || u.permissoes.includes(f.permissao)));

  function alternarPerm(p) {
    const tem = form.permissoes.includes(p);
    setForm({ ...form, permissoes: tem ? form.permissoes.filter((x) => x !== p) : [...form.permissoes, p] });
  }

  async function salvar(e) {
    e.preventDefault(); setErroModal('');
    try {
      const corpo = { nome: form.nome, cpf: form.cpf, matricula: form.matricula, telefone: form.telefone, permissoes: form.permissoes };
      if (form.id) await api(`/usuarios/${form.id}`, { metodo: 'PUT', corpo });
      else await api('/usuarios', { metodo: 'POST', corpo: { ...corpo, login: form.login, senha_inicial: form.senha_inicial } });
      setForm(null); avisar(form.id ? 'Funcionário atualizado.' : 'Funcionário cadastrado. Ele trocará a senha no primeiro acesso.'); carregar();
    } catch (e2) { setErroModal(e2.message); }
  }

  async function situacao(u, acao, msg) {
    if (acao === 'desativar' && !window.confirm(`Desativar a conta de ${u.nome}? O histórico é mantido.`)) return;
    try { await api(`/usuarios/${u.id_usuario}/situacao`, { metodo: 'PATCH', corpo: { acao } }); avisar(msg); carregar(); }
    catch (e) { setErro(e.message); }
  }

  async function excluir(u) {
    if (!window.confirm(`Excluir definitivamente a conta de ${u.nome}?`)) return;
    setErro('');
    try { await api(`/usuarios/${u.id_usuario}`, { metodo: 'DELETE' }); avisar('Funcionário excluído.'); carregar(); }
    catch (e) { setErro(e.message); }
  }

  async function redefinir(e) {
    e.preventDefault(); setErroModal('');
    try { await api(`/usuarios/${senha.usuario.id_usuario}/redefinir-senha`, { metodo: 'POST', corpo: { nova_senha: senha.nova_senha } }); setSenha(null); avisar('Senha redefinida. Será trocada no próximo acesso.'); carregar(); }
    catch (e2) { setErroModal(e2.message); }
  }

  const editar = (u) => {
    setErroModal('');
    setForm({ id: u.id_usuario, nome: u.nome, login: u.login, cpf: mascara.cpf(u.cpf), matricula: u.matricula || '', telefone: mascara.telefone(u.telefone), permissoes: [...u.permissoes] });
  };

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Contas e permissões dos funcionários
        <button className="btn p" style={{ marginLeft: 'auto', fontSize: 14 }} onClick={() => { setErroModal(''); setForm({ ...VAZIO }); }}>+ Novo funcionário</button></h2>
      <p className="sub">Somente o Gestor Local cadastra os funcionários da própria biblioteca (RN03).</p>
      <Erro msg={erro} />

      <div className="ferramentas">
        <input className="in" style={{ minWidth: 330 }} placeholder="Pesquisar por nome, login, CPF ou matrícula..." value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} />
        <select className="in" value={f.situacao} onChange={(e) => setF({ ...f, situacao: e.target.value })}>
          <option value="">Todas as situações</option>
          <option value="ATIVO">Ativos</option><option value="BLOQUEADO">Bloqueados</option><option value="INATIVO">Inativos</option>
        </select>
        <select className="in" value={f.permissao} onChange={(e) => setF({ ...f, permissao: e.target.value })}>
          <option value="">Qualquer permissão</option>
          {Object.entries(NOME_PERMISSAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {(f.busca || f.situacao || f.permissao) && <button className="btn peq" onClick={() => setF({ busca: '', situacao: '', permissao: '' })}>Limpar filtros</button>}
        <span className="nota" style={{ margin: '0 0 0 auto' }}>{filtrados.length} de {lista.length} funcionário(s)</span>
      </div>

      <div className="card">
        <table>
          <thead><tr><th>Nome</th><th>Login</th><th>CPF</th><th>Matrícula</th><th>Telefone</th><th>Permissões</th><th>Situação</th><th>Ações</th></tr></thead>
          <tbody>
            {filtrados.length === 0 && <tr><td colSpan={8} style={{ color: '#6a7682' }}>Nenhum funcionário encontrado.</td></tr>}
            {filtrados.map((u) => (
              <tr key={u.id_usuario} className={u.situacao === 'INATIVO' ? 'inativo' : ''}>
                <td>{u.nome}<div style={{ fontSize: 11, color: '#6a7682' }}>desde {formatarData(u.criado_em).slice(0, 10)}</div>{u.troca_senha && <div><span className="chip bl">Troca de senha pendente</span></div>}</td>
                <td>{u.login}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{u.cpf ? mascara.cpf(u.cpf) : '—'}</td>
                <td>{u.matricula || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{u.telefone ? mascara.telefone(u.telefone) : '—'}</td>
                <td>{u.permissoes.length ? u.permissoes.map((p) => <span key={p} className="chip bl">{NOME_PERMISSAO[p]}</span>) : <span className="chip cz">Nenhuma</span>}</td>
                <td><span className={`chip ${SITUACAO[u.situacao][0]}`}>{SITUACAO[u.situacao][1]}</span></td>
                <td>
                  <button className="btn peq" onClick={() => editar(u)}>Alterar</button>
                  {u.situacao === 'ATIVO' && <button className="btn peq" onClick={() => situacao(u, 'bloquear', 'Conta bloqueada.')}>Bloquear</button>}
                  {u.situacao === 'BLOQUEADO' && <button className="btn peq" onClick={() => situacao(u, 'desbloquear', 'Conta desbloqueada.')}>Desbloquear</button>}
                  {u.situacao !== 'INATIVO'
                    ? <button className="btn peq" onClick={() => situacao(u, 'desativar', 'Conta desativada.')}>Desativar</button>
                    : <button className="btn peq" onClick={() => situacao(u, 'reativar', 'Conta reativada.')}>Reativar</button>}
                  <button className="btn peq" onClick={() => { setErroModal(''); setSenha({ usuario: u, nova_senha: '' }); }}>Redefinir senha</button>
                  {u.pode_excluir && <button className="btn peq r" onClick={() => excluir(u)}>Excluir</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="nota">O botão Excluir só aparece para contas que nunca foram usadas, e a exclusão é definitiva. Conta com acessos ou registros não pode ser apagada: ela é desativada, preservando o histórico para a auditoria (RN15), e pode ser reativada depois.</p>
      </div>

      {form && (
        <Modal titulo={form.id ? 'Alterar funcionário' : 'Novo funcionário'} onFechar={() => setForm(null)}>
          <form onSubmit={salvar}>
            <label>Nome completo</label>
            <input className="in" maxLength={150} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} autoFocus />
            <div className="linha">
              <div><label>CPF</label><input className="in" inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: mascara.cpf(e.target.value) })} /></div>
              <div><label>Matrícula</label><input className="in" inputMode="numeric" placeholder="Somente números" value={form.matricula} onChange={(e) => setForm({ ...form, matricula: mascara.matricula(e.target.value) })} /></div>
            </div>
            <label>Telefone</label>
            <input className="in" inputMode="numeric" placeholder="(00) 00000-0000" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: mascara.telefone(e.target.value) })} />
            <div className="linha">
              <div>
                <label>Login</label>
                <input className="in" placeholder="nome.sobrenome" value={form.login} disabled={!!form.id} onChange={(e) => setForm({ ...form, login: mascara.login(e.target.value) })} />
              </div>
              {!form.id && (
                <div>
                  <label>Senha inicial</label>
                  <input className="in" type="password" value={form.senha_inicial} onChange={(e) => setForm({ ...form, senha_inicial: e.target.value })} />
                </div>
              )}
            </div>
            <label>Permissões</label>
            {Object.keys(NOME_PERMISSAO).map((p) => (
              <label key={p} className="check"><input type="checkbox" checked={form.permissoes.includes(p)} onChange={() => alternarPerm(p)} /> {NOME_PERMISSAO[p]}</label>
            ))}
            {!form.id && <p className="nota">Senha com pelo menos 8 caracteres, letras e números. O funcionário troca a senha no primeiro acesso.</p>}
            <Erro msg={erroModal} />
            <div className="acoes"><button className="btn p">Salvar</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button></div>
          </form>
        </Modal>
      )}

      {senha && (
        <Modal titulo={`Redefinir senha – ${senha.usuario.nome}`} onFechar={() => setSenha(null)}>
          <form onSubmit={redefinir}>
            <label>Nova senha provisória</label>
            <input className="in" type="password" value={senha.nova_senha} onChange={(e) => setSenha({ ...senha, nova_senha: e.target.value })} autoFocus />
            <p className="nota">O funcionário deverá trocar esta senha no próximo acesso.</p>
            <Erro msg={erroModal} />
            <div className="acoes"><button className="btn p">Redefinir</button><button type="button" className="btn" onClick={() => setSenha(null)}>Cancelar</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
