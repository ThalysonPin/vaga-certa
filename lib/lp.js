/* Vaga Certa · peças da página inicial montadas no servidor (a página não tem JavaScript próprio).
   Scanner do topo: currículos fictícios passam por uma linha; antes dela aparecem do jeito comum,
   com nota baixa; depois dela, reescritos pela Vaga Certa, com nota alta. */
'use strict';

const PESSOAS = [
  { nome: 'Ana Paula Ribeiro', cargo: 'Operadora de Caixa', antes: 28, depois: 94, cor: 'navy', foto: true },
  { nome: 'Carlos Eduardo Lima', cargo: 'Auxiliar de Produção', antes: 22, depois: 91, cor: 'blue', foto: false },
  { nome: 'Juliana Martins', cargo: 'Recepcionista', antes: 35, depois: 93, cor: 'navy', foto: true },
  { nome: 'Rafael Souza Prado', cargo: 'Vendedor', antes: 41, depois: 89, cor: 'blue', foto: true },
  { nome: 'Bruna Oliveira', cargo: 'Auxiliar Administrativo', antes: 31, depois: 96, cor: 'navy', foto: false },
  { nome: 'Diego Ferreira', cargo: 'Motorista Entregador', antes: 38, depois: 88, cor: 'blue', foto: true }
];

const iniciais = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const linhas = (n, cls = '') => Array.from({ length: n }, (_, i) => `<i class="${cls}${i % 3 === 2 ? ' s' : ''}"></i>`).join('');
const nota = (n, ruim) => `<span class="sc-badge${ruim ? ' sc-badge--bad' : ''}"><span class="sc-badge__ring" style="--p:${n}"><b>${n}</b></span>Pontuação</span>`;

function antigo(p, i) {
  const estilos = ['a', 'b', 'c'];
  return `<div class="sc-card sc-old sc-old--${estilos[i % 3]}">${nota(p.antes, true)}
    <p class="sc-old__t">CURRÍCULO</p>
    ${p.foto && i % 2 ? '<span class="sc-old__foto"></span>' : ''}
    <p class="sc-old__n">${p.nome.toLowerCase()}</p>
    <div class="sc-lines">${linhas(4)}</div>
    <p class="sc-old__h">objetivo:</p><div class="sc-lines">${linhas(2)}</div>
    <p class="sc-old__h">experiencias</p><div class="sc-lines">${linhas(5)}</div>
  </div>`;
}

function novo(p) {
  return `<div class="sc-card sc-new sc-new--${p.cor}">${nota(p.depois, false)}
    <div class="sc-new__top">${p.foto ? `<span class="sc-new__av">${iniciais(p.nome)}</span>` : ''}<div><p class="sc-new__n">${p.nome}</p><p class="sc-new__c">${p.cargo}</p></div></div>
    <p class="sc-new__h">Resumo profissional</p><div class="sc-lines">${linhas(3)}</div>
    <p class="sc-new__h">Experiência</p><div class="sc-lines">${linhas(4)}</div>
    <p class="sc-new__h">Habilidades</p><div class="sc-tags"><i></i><i></i><i></i><i></i></div>
  </div>`;
}

let cache = null;
function scannerHtml() {
  if (cache) return cache;
  // Três cópias da fileira: a animação anda uma cópia e recomeça sem emenda.
  const fileira = fn => Array.from({ length: 3 }, () => PESSOAS.map(fn).join('')).join('');
  cache = `<div class="scan" aria-hidden="true">
    <div class="scan__layer scan__layer--old"><div class="scan__track">${fileira(antigo)}</div></div>
    <div class="scan__layer scan__layer--new"><div class="scan__track">${fileira(novo)}</div></div>
    <div class="scan__line"><span>Vaga Certa</span></div>
  </div>`;
  return cache;
}

module.exports = { scannerHtml, PESSOAS };
