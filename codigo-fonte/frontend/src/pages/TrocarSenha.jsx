import React, { useState } from 'react';
import { api } from '../api.js';
import { Erro } from '../components/Layout.jsx';

// Troca obrigatória da senha inicial no primeiro acesso (RF02 / RNF02)
export default function TrocarSenha({ onConcluir }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [conf, setConf] = useState('');
  const [erro, setErro] = useState('');

  async function salvar(e) {
    e.preventDefault();
    setErro('');
    if (nova !== conf) { setErro('A confirmação não confere com a nova senha.'); return; }
    try { onConcluir(await api('/auth/trocar-senha', { metodo: 'POST', corpo: { senha_atual: atual, nova_senha: nova } })); }
    catch (e2) { setErro(e2.message); }
  }

  return (
    <div className="conteudo">
      <form className="card login" onSubmit={salvar}>
        <h2>Troque sua senha inicial</h2>
        <p className="sub" style={{ marginTop: 0 }}>Por segurança, defina uma senha pessoal antes de continuar.</p>
        <label>Senha atual (inicial)</label>
        <input className="in" type="password" value={atual} onChange={(e) => setAtual(e.target.value)} />
        <label>Nova senha</label>
        <input className="in" type="password" value={nova} onChange={(e) => setNova(e.target.value)} />
        <label>Confirmar nova senha</label>
        <input className="in" type="password" value={conf} onChange={(e) => setConf(e.target.value)} />
        <Erro msg={erro} />
        <div style={{ marginTop: 16 }}><button className="btn p">Salvar nova senha</button></div>
        <p className="nota">Mínimo de 8 caracteres, com letras e números.</p>
      </form>
    </div>
  );
}
