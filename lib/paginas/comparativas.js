/* Páginas comparativas. Preços dos concorrentes conferidos nos sites deles em 22/12/2026:
   ao revisar, atualize SITES e a data ATUALIZADA em index.js. */
const fora = (url, nome) => `<a href="${url}" target="_blank" rel="nofollow noopener">${nome}</a>`;
const SITES = {
  prepara: { nome: 'PreparaCV', semana: 29.9, mes: 54.9, url: 'https://www.prepara.cv/pricing' },
  gera: { nome: 'GeraCV', mes: 19.9, vitalicio: 97, url: 'https://geracv.com/precos' },
  fast: { nome: 'FastCurrículo', unico: 1.99, url: 'https://fastcurriculo.com.br/' },
  ajusta: { nome: 'AjustaCV', unico: 4.9, melhorar: 9.9, url: 'https://ajustacv.com/criar-curriculo-com-ia' },
  pro: { nome: 'Currículo Pro IA', unico: 27.9, url: 'https://curriculoproia.online/' },
  pros: { nome: 'CurrículosPro IA', unico: 19.7, url: 'https://curriculoproia.com.br/' }
};
const S = SITES, L = s => fora(s.url, s.nome);

const PASSOS = c => `<ol class="pg-passos">
  <li><b>Responda o quiz.</b> Você escolhe até 3 vagas e conta sua experiência, seus cursos e seus contatos. Dá para fazer tudo pelo celular.</li>
  <li><b>Veja sua nota e o match.</b> A IA mostra o quanto você combina com cada vaga. O currículo em si só abre depois do pagamento.</li>
  <li><b>Pague ${c.preco} no Pix e baixe.</b> Os 2 PDFs e a carta são liberados assim que o banco confirma.</li></ol>`;

module.exports = [
  {
    url: '/melhor-site-curriculo-ia-sem-assinatura',
    link: 'Melhor site de currículo com IA sem assinatura', rodape: 'Melhor site de currículo sem assinatura',
    titulo: () => 'Melhor site de currículo com IA sem assinatura (2026)',
    desc: c => `Compare preços de sites de currículo com IA. No Vaga Certa, ${c.preco} uma vez no Pix, sem assinatura: 2 PDFs, carta e match com as vagas.`,
    h1: 'Melhor site para fazer currículo com IA pagando uma vez (sem assinatura)',
    resposta: c => `Para pagar uma vez só e receber o pacote pronto, o Vaga Certa custa <b>${c.preco}, pagamento único no Pix</b>: 2 currículos em PDF, carta e match com as vagas. É para quem procura emprego pelo celular. Há opções mais baratas na tabela.`,
    corpo: c => `
  <h2>Quanto custa cada site</h2>
  ${c.tabela(`Preços vistos nos sites em ${c.data}. Eles podem mudar: confira antes de pagar.`, ['Site', 'Preço', 'Cobrança', 'O que vem'], [
    { nosso: true, c: ['Vaga Certa', c.preco, 'Uma vez, no Pix', '2 currículos em PDF (simples e com foto), carta de apresentação e match com até 3 vagas'] },
    { c: [L(S.fast), c.brl(S.fast.unico), 'Uma vez por currículo, no Pix', '1 currículo em PDF, com modelo à sua escolha'] },
    { c: [L(S.ajusta), `${c.brl(S.ajusta.unico)} (criar) ou ${c.brl(S.ajusta.melhorar)} (melhorar)`, 'Uma vez por pedido, no Pix', 'Currículo escrito com IA e enviado por e-mail'] },
    { c: [L(S.pros), `A partir de ${c.brl(S.pros.unico)}`, 'Uma vez, por análise', '1 análise com IA, currículo em PDF ou Word e simulador de entrevista'] },
    { c: [L(S.pro), c.brl(S.pro.unico), 'Uma vez (Pix, cartão ou boleto)', 'Currículo com IA para cada vaga, carta e preparação para entrevista'] },
    { c: [L(S.gera), `${c.brl(S.gera.mes)} por mês ou ${c.brl(S.gera.vitalicio)} vitalício`, 'Assinatura ou pagamento único', 'Currículos ilimitados e versão para cada vaga. Tem plano grátis com marca-d’água'] },
    { c: [L(S.prepara), `${c.brl(S.prepara.semana)} por 7 dias ou ${c.brl(S.prepara.mes)} por 30 dias`, 'Assinatura', 'Kits de candidatura por vaga, chat e simulação de entrevista. Tem plano grátis limitado'] }
  ])}
  <h2>Qual escolher no seu caso</h2>
  <h3>Quero só o menor preço</h3>
  <p>O Vaga Certa não é o mais barato. O FastCurrículo cobra ${c.brl(S.fast.unico)} e o AjustaCV cria um currículo por ${c.brl(S.ajusta.unico)}. Se você já sabe o que escrever e precisa de um PDF só, eles podem bastar.</p>
  <h3>Quero adaptar o currículo para cada anúncio de vaga</h3>
  <p>Se você se candidata a muitas vagas diferentes e quer uma versão para cada uma, um plano sem limite faz mais sentido. O GeraCV e o PreparaCV funcionam assim. Veja a comparação ${c.link('/vaga-certa-vs-geracv')}.</p>
  <h3>Quero o pacote pronto e pagar uma vez só</h3>
  <p>Aqui o Vaga Certa se encaixa melhor. Você responde um quiz, paga ${c.preco} uma vez e recebe 2 currículos e a carta, sem precisar lembrar de cancelar nada.</p>
  <h2>O que vem no Vaga Certa por ${c.preco}</h2>
  <h3>2 currículos em PDF</h3>
  <p>Um simples, bom para cadastrar em site de vagas. Outro com foto, bom para mandar no WhatsApp ou entregar impresso.</p>
  <h3>Carta de apresentação</h3>
  <p>Um texto curto, escrito para as vagas que você escolheu, pronto para anexar ou colar no e-mail.</p>
  <h3>Match com as vagas que você escolheu</h3>
  <p>Uma porcentagem mostra o quanto o seu perfil combina com cada vaga e o que falta melhorar.</p>
  <h2>Como funciona</h2>
  ${PASSOS(c)}`,
    faq: c => [
      ['Qual site faz currículo com IA sem assinatura?', `O Vaga Certa (${c.preco}), o FastCurrículo (${c.brl(S.fast.unico)}), o AjustaCV (a partir de ${c.brl(S.ajusta.unico)}), o CurrículosPro IA (a partir de ${c.brl(S.pros.unico)}) e o Currículo Pro IA (${c.brl(S.pro.unico)}) cobram uma vez só. O GeraCV tem um plano vitalício de ${c.brl(S.gera.vitalicio)}.`],
      ['Quanto custa o Vaga Certa?', `Custa ${c.preco}, em pagamento único no Pix. O valor inclui 2 currículos em PDF, carta de apresentação e match com até 3 vagas.`],
      ['O Vaga Certa é o mais barato?', 'Não. Há sites que cobram menos por um currículo só. O Vaga Certa entrega um pacote com 2 currículos, carta e match, e você paga uma vez.'],
      ['Vejo o currículo antes de pagar?', 'Não. Antes de pagar você vê a sua nota, o match e o que melhorar. Os arquivos são liberados depois que o Pix é confirmado.'],
      ['Tem cobrança depois?', 'Não. É um Pix só, sem cartão, sem mensalidade e sem renovação.']
    ]
  },
  {
    url: '/curriculo-ia-pix-pagamento-unico',
    link: 'Currículo com IA no Pix: quanto custa', rodape: 'Currículo no Pix: quanto custa',
    titulo: () => 'Currículo com IA no Pix: quanto custa de verdade',
    desc: c => `Veja o custo total em 1, 3 e 6 meses: assinatura semanal, mensal e pagamento único. No Vaga Certa é ${c.preco} uma vez no Pix, sem renovação.`,
    h1: 'Currículo com IA no Pix: quanto custa de verdade',
    resposta: c => `No Vaga Certa, o currículo com IA custa <b>${c.preco}, pagamento único no Pix</b>, com 2 PDFs, carta e match com as vagas. É para quem quer resolver agora: em 1, 3 ou 6 meses, o total é o mesmo.`,
    corpo: c => {
      const x = (v, n) => c.brl(v * n), semana = S.prepara.semana;
      return `
  <h2>Quanto você paga em 1, 3 e 6 meses</h2>
  ${c.tabela(`Total se você não cancelar. Preços vistos nos sites em ${c.data}.`, ['Site e plano', '1 mês', '3 meses', '6 meses'], [
    { nosso: true, c: ['Vaga Certa (único)', c.preco, c.preco, c.preco] },
    { c: [`${L(S.fast)} (único)`, c.brl(S.fast.unico), c.brl(S.fast.unico), c.brl(S.fast.unico)] },
    { c: [`${L(S.ajusta)} (único, criar)`, c.brl(S.ajusta.unico), c.brl(S.ajusta.unico), c.brl(S.ajusta.unico)] },
    { c: [`${L(S.pros)} (1 análise)`, c.brl(S.pros.unico), c.brl(S.pros.unico), c.brl(S.pros.unico)] },
    { c: [`${L(S.pro)} (único)`, c.brl(S.pro.unico), c.brl(S.pro.unico), c.brl(S.pro.unico)] },
    { c: [`${L(S.gera)} (mensal)`, x(S.gera.mes, 1), x(S.gera.mes, 3), x(S.gera.mes, 6)] },
    { c: [`${L(S.gera)} (vitalício)`, c.brl(S.gera.vitalicio), c.brl(S.gera.vitalicio), c.brl(S.gera.vitalicio)] },
    { c: [`${L(S.prepara)} (30 dias)`, x(S.prepara.mes, 1), x(S.prepara.mes, 3), x(S.prepara.mes, 6)] },
    { c: [`${L(S.prepara)} (7 dias)`, x(semana, 4), x(semana, 13), x(semana, 26)] }
  ])}
  <p class="pg-nota">Conta do plano de 7 dias: 4 semanas em 1 mês, 13 em 3 meses e 26 em 6 meses. No pagamento único, a conta é de um pedido. Outro currículo é um novo pagamento.</p>
  <h2>Quando a assinatura fica mais cara</h2>
  <h3>Plano semanal</h3>
  <p>${semana > c.n ? `A primeira semana do PreparaCV (${c.brl(semana)}) já custa mais que o Vaga Certa (${c.preco}). Na segunda semana, o total chega a ${x(semana, 2)}.` : `Na segunda semana, o plano semanal do PreparaCV soma ${x(semana, 2)}. No Vaga Certa, são ${c.preco} uma vez.`} Quem procura emprego costuma levar mais de uma semana, então faça a conta antes de assinar.</p>
  <h3>Plano mensal</h3>
  <p>${Math.abs(S.gera.mes - c.n) < 0.5 ? `Um mês de GeraCV (${c.brl(S.gera.mes)}) custa praticamente o mesmo que o Vaga Certa.` : `Um mês de GeraCV custa ${c.brl(S.gera.mes)}, e o Vaga Certa custa ${c.preco} uma vez.`} A diferença aparece se você esquecer de cancelar: em 3 meses, são ${x(S.gera.mes, 3)}.</p>
  <h2>Quando a assinatura vale a pena</h2>
  <p>Se você manda currículo para muitas vagas diferentes e quer uma versão para cada anúncio, um plano sem limite pode compensar. Nesse caso, compare ${c.link('/vaga-certa-vs-geracv')}. E anote o dia da renovação.</p>
  <h2>O que está incluído nos ${c.preco}</h2>
  ${c.ul(['2 currículos em PDF: um simples e um com foto', 'Carta de apresentação para as vagas que você escolheu', 'Match: o quanto você combina com cada vaga (até 3)', 'Nenhuma renovação: o Pix é pago uma vez e pronto'])}
  <h2>Como funciona o pagamento no Pix</h2>
  <ol class="pg-passos"><li><b>Responda o quiz</b> e veja sua nota.</li><li><b>Gere o Pix de ${c.preco}</b> e pague no aplicativo do seu banco, com o código copia e cola.</li><li><b>Baixe os arquivos.</b> Eles são liberados assim que o banco confirma. Não precisa de cartão.</li></ol>`;
    },
    faq: c => [
      ['Quanto custa um currículo com IA no Pix?', `No Vaga Certa, ${c.preco}, uma vez só. Entre os sites que comparamos, o pagamento único vai de ${c.brl(S.fast.unico)} a ${c.brl(S.pro.unico)}, e o plano vitalício do GeraCV custa ${c.brl(S.gera.vitalicio)}.`],
      ['Pagando no Pix, tem renovação automática?', 'No Vaga Certa, não. O Pix é pago uma vez, e não pedimos cartão.'],
      ['Preciso pagar para responder o quiz?', `Não. Você responde e vê a sua nota sem pagar. Os ${c.preco} são para liberar os 2 currículos e a carta.`],
      ['E se eu precisar de outro currículo depois?', 'Se for para outra área, você faz um novo pedido e paga de novo. Se isso acontece toda semana, uma assinatura pode sair melhor.']
    ]
  },
  {
    url: '/vaga-certa-vs-geracv',
    link: 'Vaga Certa ou GeraCV',
    titulo: () => 'Vaga Certa ou GeraCV: qual escolher? Preço e diferenças',
    desc: c => `Vaga Certa: ${c.preco} uma vez no Pix, com 2 PDFs e carta. GeraCV: ${c.brl(S.gera.mes)} por mês ou ${c.brl(S.gera.vitalicio)} vitalício. Veja qual combina com você.`,
    h1: 'Vaga Certa ou GeraCV: qual escolher?',
    resposta: c => `Começa do zero, pelo celular, e quer pagar uma vez? <b>Vaga Certa: ${c.preco} no Pix</b>, com 2 PDFs, carta e match. Já tem currículo ou LinkedIn e quer uma versão por vaga? <b>GeraCV: ${c.brl(S.gera.mes)} por mês ou ${c.brl(S.gera.vitalicio)} vitalício</b>.`,
    corpo: c => `
  <h2>Comparação lado a lado</h2>
  ${c.tabela(`Informações do site do GeraCV em ${c.data}.`, ['O que comparar', 'Vaga Certa', L(S.gera)], [
    { c: ['Preço', `${c.preco}, uma vez`, `${c.brl(S.gera.mes)} por mês ou ${c.brl(S.gera.vitalicio)} vitalício`] },
    { c: ['Plano grátis', 'Não. Só a nota e o match são grátis', 'Sim: 1 currículo em PDF com marca-d’água'] },
    { c: ['Pagamento', 'Pix', 'Pix, boleto ou cartão'] },
    { c: ['Como você começa', 'Respondendo um quiz, ou enviando um currículo que já tem', 'Preenchendo os dados ou importando do LinkedIn'] },
    { c: ['Quantos currículos', '2 em PDF (simples e com foto), para até 3 vagas', 'Ilimitados nos planos pagos'] },
    { c: ['Versão para cada anúncio', 'Não. Usa o cargo que você escolheu', 'Sim. Você cola a descrição da vaga'] },
    { c: ['Carta de apresentação', 'Incluída', 'Tem ferramenta de carta'] },
    { c: ['Editar e mudar o modelo', 'Não. O PDF já vem pronto', 'Sim, com mais de 20 modelos'] }
  ])}
  <h2>Quando o GeraCV é melhor</h2>
  ${c.ul(['Você já tem um currículo bom ou um LinkedIn completo e quer adaptar para cada vaga.', 'Você se candidata a muitas vagas de áreas diferentes no mesmo mês.', 'Você gosta de mexer no texto, nas cores e no modelo.', 'Você quer testar sem pagar e não liga para a marca-d’água.'])}
  <h2>Quando o Vaga Certa é melhor</h2>
  ${c.ul(['Você vai começar do zero e não sabe o que escrever: o quiz pergunta e a IA escreve.', 'Você está no celular e quer receber o PDF pronto para mandar no WhatsApp.', 'Você procura vaga operacional ou administrativa, como atendente, vendedor ou auxiliar.', `Você quer pagar ${c.preco} uma vez e não ter plano para cancelar.`])}
  <h2>E no preço, quem ganha?</h2>
  <p>${Math.abs(S.gera.mes - c.n) < 0.5 ? `No primeiro mês, dá quase empate: ${c.preco} aqui e ${c.brl(S.gera.mes)} lá.` : `No primeiro mês, são ${c.preco} aqui e ${c.brl(S.gera.mes)} lá.`} Se você usar o GeraCV por 3 meses, o total vai a ${c.brl(S.gera.mes * 3)}. Em troca, ele faz currículos sem limite. Se você só precisa de um currículo bem feito, pagar uma vez resolve. Veja as contas em ${c.link('/curriculo-ia-pix-pagamento-unico')}.</p>`,
    faq: c => [
      ['O GeraCV é grátis?', 'Tem um plano grátis com 1 currículo e PDF com marca-d’água. Para tirar a marca e criar sem limite, é preciso pagar.'],
      ['Qual é mais barato, Vaga Certa ou GeraCV?', `O Vaga Certa custa ${c.preco} uma vez, e o GeraCV custa ${c.brl(S.gera.mes)} por mês.${Math.abs(S.gera.mes - c.n) < 0.5 ? ' No primeiro mês, é quase o mesmo valor.' : ''} Em 3 meses de assinatura, o GeraCV soma ${c.brl(S.gera.mes * 3)}.`],
      ['Já tenho currículo. Posso usar o Vaga Certa?', 'Pode. Dá para enviar o arquivo em PDF, Word ou foto, e a IA reescreve para as vagas que você escolher. Para adaptar a cada anúncio, o GeraCV é mais indicado.'],
      ['Posso usar os dois?', 'Pode. Uma opção é começar com o currículo pronto do Vaga Certa e usar o GeraCV se depois precisar de várias versões.']
    ]
  }
];
