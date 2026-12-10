// OpenRouter simulado para os testes (porta 4700): responde o JSON do caminho
// "enviar meu currículo" e guarda a última requisição para conferência.
import http from 'node:http';
let last = null;
const IMPORT = {
  titulo_perfil: 'Atendimento com organização',
  resumo_ia: 'Você tem experiência real em caixa e atendimento.',
  qualidades: [{ nome: 'Organização', descricao: 'Fechava o caixa sem diferença.' }, { nome: 'Responsabilidade', descricao: 'Cuidava dos valores da loja.' }, { nome: 'Atendimento', descricao: 'Lidava com clientes todos os dias.' }],
  compatibilidade: [{ vaga: 'Auxiliar administrativo', percentual: 82, motivo: 'Experiência com rotina e valores.', dica: 'Faça um curso de Excel.' }],
  curriculo: {
    titulo: 'Auxiliar Administrativo', objetivo: 'Atuar como Auxiliar Administrativo, apoiando a rotina do escritório com organização e atendimento cordial.',
    resumo: 'Profissional com ensino médio completo e dois anos de experiência como operadora de caixa, com atendimento ao cliente, conferência de valores e fechamento de caixa. Perfil organizado e responsável, com disposição para aprender rotinas administrativas.',
    experiencias: [{ cargo: 'Operadora de Caixa', empresa: 'Mercado do Zé', periodo: '2022 a 2024', atividades: ['Atendimento ao cliente no caixa', 'Recebimento de valores e troco', 'Fechamento diário de caixa com conferência'] }],
    formacao: [{ curso: 'Ensino Médio', instituicao: '', periodo: 'Concluído' }], cursos: ['Informática básica'],
    habilidades: ['Atendimento ao cliente', 'Operação de caixa', 'Conferência de valores', 'Informática básica', 'Organização de documentos', 'Controle de troco'],
    competencias: ['Organização', 'Responsabilidade', 'Comunicação', 'Pontualidade'], idiomas: ['Português (nativo)'], adicionais: ['Início imediato']
  },
  original: {
    titulo: '', objetivo: 'trabalhar em qualquer área', resumo: 'Sou esforçada e honesta!!',
    experiencias: [{ cargo: 'caixa', empresa: 'Mercado do Zé', periodo: '2 anos', atividades: ['fazia caixa e ajudava em tudo'] }],
    formacao: [], cursos: ['informatica'], habilidades: [], competencias: [], idiomas: [], adicionais: []
  },
  problemas: ['Objetivo vago, sem o nome da vaga', 'Sem resumo profissional', 'Atividades sem detalhe', 'Faltam habilidades'],
  respostas: { escolaridade: { nivel: 'Ensino médio', situacao: 'Concluído' }, temExperiencia: 'sim', experiencias: [{ cargo: 'Operadora de caixa', empresa: 'Mercado do Zé', inicio: '2022', fim: '2024', atividades: 'caixa e reposição' }], habilidades: ['Caixa'], competencias: ['Organização', 'Responsabilidade'], cursos: [{ nome: 'Informática' }] }
};
http.createServer((req, res) => {
  if (req.url === '/__last') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(last)); }
  const auth = req.headers.authorization || '';
  if (req.url === '/key') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ data: /semcredito/.test(auth) ? { limit: 20, limit_remaining: 0.04, usage: 19.96 } : { limit: 50, limit_remaining: 42.5, usage: 7.5 } }));
  }
  if (/semcredito/.test(auth)) { req.resume(); res.writeHead(402); return res.end('{"error":{"message":"Insufficient credits"}}'); }
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const j = JSON.parse(body || '{}'); last = { ...j, auth };
    const sys = (j.messages || [])[0]?.content || '';
    const user = JSON.stringify((j.messages || [])[1]?.content || '');
    let out;
    if (/ENTRADA DIFERENTE/.test(sys) && /SEM CREDITO/.test(user)) { res.writeHead(402); return res.end('{"error":{"message":"Insufficient credits"}}'); }
    if (/ENTRADA DIFERENTE/.test(sys)) out = /RECEITA DE BOLO/.test(user) ? { erro: 'nao_e_curriculo' } : IMPORT;
    else { res.writeHead(500); return res.end('{"error":{"message":"mock: use o gerador local"}}'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: 'mock/claude', choices: [{ message: { content: JSON.stringify(out) } }], usage: {} }));
  });
}).listen(4700, () => console.log('mock openrouter :4700'));
