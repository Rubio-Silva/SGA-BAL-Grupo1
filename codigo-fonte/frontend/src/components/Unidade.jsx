import React from 'react';

// Unidades de medida de copa e papelaria (lista para escolher, sem digitar)
export const UNIDADES = ['Unidade', 'Caixa', 'Pacote', 'Resma', 'Frasco', 'Rolo', 'Bloco', 'Fardo', 'Kg', 'Litro'];

export default function SelectUnidade({ value, onChange, ...props }) {
  // Mantém uma unidade antiga que não esteja na lista
  const opcoes = value && !UNIDADES.includes(value) ? [value, ...UNIDADES] : UNIDADES;
  return (
    <select className="in" value={value || ''} onChange={(e) => onChange(e.target.value)} {...props}>
      <option value="">Selecione...</option>
      {opcoes.map((u) => <option key={u} value={u}>{u}</option>)}
    </select>
  );
}
