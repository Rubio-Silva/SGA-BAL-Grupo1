import React, { useEffect, useState } from 'react';
import { api, mascara } from '../api.js';
import { Erro } from '../components/Layout.jsx';

// Tela de acesso (Figura 8 da ERS): biblioteca, login e senha
export default function Login({ onEntrar }) {
  const [bibliotecas, setBibliotecas] = useState([]);
  const [idBib, setIdBib] = useState('');
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api('/bibliotecas-ativas')
      .then((l) => { setBibliotecas(l); if (l.length) setIdBib(String(l[0].id_biblioteca)); })
      .catch((e) => setErro(e.message));
  }, []);

  async function entrar(e) {
    e.preventDefault();
    setErro(''); setEnviando(true);
    try {
      const r = await api('/auth/login', { metodo: 'POST', corpo: { id_biblioteca: idBib === 'EC' ? 'EC' : Number(idBib), login, senha } });
      onEntrar(r.token, r.usuario);
    } catch (e2) { setErro(e2.message); } finally { setEnviando(false); }
  }

  return (
    <div className="conteudo">
      <form className="card login" onSubmit={entrar}>
        <h2>Acesso ao módulo</h2>
        <label>Biblioteca</label>
        <select className="in" value={idBib} onChange={(e) => setIdBib(e.target.value)}>
          {bibliotecas.map((b) => <option key={b.id_biblioteca} value={b.id_biblioteca}>{b.nome}</option>)}
          <option value="EC">Estoque Central (canal de pedidos)</option>
        </select>
        <label>Login</label>
        <input className="in" value={login} onChange={(e) => setLogin(mascara.login(e.target.value))} autoComplete="username" autoFocus />
        <label>Senha</label>
        <input className="in" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
        <Erro msg={erro} />
        <div style={{ marginTop: 16 }}>
          <button className="btn p" disabled={enviando}>{enviando ? 'Entrando...' : 'Entrar'}</button>
        </div>
        <p className="nota">Senha armazenada somente como hash. Conta bloqueada após tentativas inválidas.</p>
      </form>
    </div>
  );
}
