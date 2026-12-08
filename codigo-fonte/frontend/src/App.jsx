import React, { useEffect, useState } from 'react';
import { api, sessao, definirAoExpirar } from './api.js';
import { TopBar } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import TrocarSenha from './pages/TrocarSenha.jsx';
import Home from './pages/Home.jsx';
import Produtos from './pages/Produtos.jsx';
import Contas from './pages/Contas.jsx';
import Biblioteca from './pages/Biblioteca.jsx';
import Pedidos from './pages/Pedidos.jsx';
import Canal from './pages/Canal.jsx';
import Ocorrencias from './pages/Ocorrencias.jsx';
import Movimentacoes from './pages/Movimentacoes.jsx';
import Relatorios from './pages/Relatorios.jsx';
import Auditoria from './pages/Auditoria.jsx';

const TITULOS = {
  home: 'Início', produtos: 'Estoque local', contas: 'Contas e permissões', biblioteca: 'Minha biblioteca',
  pedidos: 'Pedidos', canal: 'Canal de Pedidos', ocorrencias: 'Ocorrências', movimentacoes: 'Saídas e movimentações',
  relatorios: 'Relatórios', auditoria: 'Histórico e auditoria',
};
const PAGINAS = { home: Home, produtos: Produtos, contas: Contas, biblioteca: Biblioteca, pedidos: Pedidos, canal: Canal, ocorrencias: Ocorrencias, movimentacoes: Movimentacoes, relatorios: Relatorios, auditoria: Auditoria };

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(!!sessao.token());
  const [nav, setNav] = useState({ tela: 'home', param: null });
  const { tela, param } = nav;
  const irPara = (t, p = null) => { setNav({ tela: t, param: p }); window.scrollTo(0, 0); };
  const [aviso, setAviso] = useState('');

  const sair = () => { sessao.limpar(); setUsuario(null); setNav({ tela: 'home', param: null }); };

  useEffect(() => {
    definirAoExpirar(() => { sair(); });
    if (sessao.token()) {
      api('/auth/me').then(setUsuario).catch(() => sessao.limpar()).finally(() => setCarregando(false));
    }
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 3000);
    return () => clearTimeout(t);
  }, [aviso]);

  if (carregando) return null;

  if (!usuario) {
    return (
      <>
        <TopBar titulo="Estoque Local" />
        <Login onEntrar={(token, u) => { sessao.salvar(token); setUsuario(u); setNav({ tela: 'home', param: null }); }} />
      </>
    );
  }

  if (usuario.troca_senha) {
    return (
      <>
        <TopBar titulo="Primeiro acesso" usuario={usuario} onSair={sair} />
        <TrocarSenha onConcluir={(u) => { setUsuario(u); setAviso('Senha alterada com sucesso.'); }} />
      </>
    );
  }

  const Pagina = PAGINAS[tela] || Home;
  const props = { usuario, irPara, avisar: setAviso, param };
  return (
    <>
      <TopBar titulo={TITULOS[tela]} usuario={usuario} onSair={sair} />
      <div className="conteudo">
        <Pagina key={tela + JSON.stringify(param)} {...props} />
      </div>
      {aviso && <div className="sucesso">✔ {aviso}</div>}
    </>
  );
}
