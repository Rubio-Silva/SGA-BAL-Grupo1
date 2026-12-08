import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Erro } from '../components/Layout.jsx';

// RF_B3 - Utilizar cadastro de bibliotecas (somente consulta; cadastro mantido pelo sistema da Prefeitura)
export default function Biblioteca({ irPara }) {
  const [b, setB] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { api('/bibliotecas/minha').then(setB).catch((e) => setErro(e.message)); }, []);

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Minha biblioteca</h2>
      <Erro msg={erro} />
      {b && (
        <div className="card" style={{ maxWidth: 640 }}>
          <label>Nome</label><div className="in">{b.nome}</div>
          <label>Endereço</label><div className="in">{b.endereco || '—'}</div>
          <div className="linha">
            <div><label>Situação</label><div className="in"><span className={`chip ${b.situacao === 'ATIVA' ? 'ok' : 'no'}`}>{b.situacao === 'ATIVA' ? 'Ativa' : 'Inativa'}</span></div></div>
            <div><label>Usuários ativos</label><div className="in">{b.usuarios_ativos}</div></div>
            <div><label>Produtos ativos</label><div className="in">{b.produtos_ativos}</div></div>
          </div>
          <p className="nota">O cadastro das bibliotecas é mantido pelo sistema da Prefeitura. O módulo apenas utiliza esses dados para identificar a unidade e isolar as informações (RF_B3).</p>
        </div>
      )}
    </>
  );
}
