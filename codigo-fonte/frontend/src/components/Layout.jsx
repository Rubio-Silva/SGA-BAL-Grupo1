import React from 'react';
import { NOME_PERFIL } from '../api.js';

// Barra superior igual aos protótipos: "SGA-BAL › Tela" e perfil · biblioteca
export function TopBar({ titulo, usuario, onSair }) {
  return (
    <div className="top">
      <b>SGA-BAL › {titulo}</b>
      {usuario ? (
        <div className="direita">
          <span>{NOME_PERFIL[usuario.perfil]} · {usuario.biblioteca_nome || 'Canal de Pedidos'}</span>
          <button className="sair" onClick={onSair}>Sair</button>
        </div>
      ) : (
        <span>Copa e papelaria</span>
      )}
    </div>
  );
}

export function Modal({ titulo, onFechar, children }) {
  return (
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="modal">
        <div className="cab"><span>{titulo}</span><button onClick={onFechar} aria-label="Fechar">×</button></div>
        <div className="corpo">{children}</div>
      </div>
    </div>
  );
}

export function Erro({ msg }) {
  return msg ? <div className="erro">{msg}</div> : null;
}
