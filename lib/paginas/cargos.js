/* Páginas por cargo: mesmo modelo, texto próprio para cada uma.
   Os currículos são exemplos fictícios, e a página avisa isso. */
const A = '/curriculo/atendente', V = '/curriculo/vendedor', AD = '/curriculo/auxiliar-administrativo', R = '/curriculo/recepcionista',
  O = '/curriculo/operador-de-loja', P = '/curriculo/primeiro-emprego', E = '/curriculo/auxiliar-de-estoque';

/* Monta a página a partir dos dados do cargo. */
function pagina(d) {
  return {
    cargo: true, url: d.url, link: d.link, h1: d.h1, vizinhos: d.vizinhos,
    titulo: () => d.titulo, desc: c => d.desc(c.preco), resposta: c => d.resposta(c.preco),
    corpo: c => `
  <h2>${d.h2Exemplo}</h2>
  ${c.exemplo(d.ex)}
  <h2>${d.h2Colocar}</h2>
  ${d.colocar.map(([t, x]) => `<h3>${t}</h3>${Array.isArray(x) ? c.ul(x) : `<p>${x}</p>`}`).join('\n')}
  <h3>Palavras-chave que as vagas pedem</h3>
  <p>${d.introChaves}</p>${c.tags(d.chaves)}
  <h2>Erros que eliminam o candidato</h2>
  ${d.erros.map(([t, x]) => `<h3>${t}</h3><p>${x}</p>`).join('\n')}
  <h2>Quer o seu pronto?</h2>
  <p>${d.fecho(c.preco)}</p>
  ${c.cta}`,
    faq: c => d.faq(c.preco)
  };
}

module.exports = [
  {
    url: A, link: 'Currículo de atendente', vizinhos: [R, V, O],
    titulo: 'Currículo de atendente: exemplo pronto e o que colocar',
    desc: p => `Exemplo de currículo de atendente, palavras-chave das vagas e erros que eliminam. Faça o seu com IA por ${p}, pagamento único no Pix.`,
    h1: 'Currículo de atendente: exemplo e o que colocar',
    resposta: p => `O currículo de atendente deve dizer onde você atendeu e o que resolvia. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve para loja, lanchonete, farmácia e clínica.`,
    h2Exemplo: 'Exemplo de currículo de atendente',
    ex: { nome: 'Camila Rocha', cargo: 'Atendente', cidade: 'Dourados, MS',
      objetivo: 'Vaga de atendente em loja ou lanchonete.',
      resumo: 'Atendente com 2 anos de experiência em balcão e WhatsApp. Prática com caixa, pedidos e horário de movimento. Disponível para trabalhar aos fins de semana.',
      exp: [
        { cargo: 'Atendente', onde: 'Lanchonete Bom Lanche', quando: '03/2024 a 10/2026', itens: ['Atendimento de cerca de 80 clientes por dia no balcão e pelo WhatsApp', 'Registro de pedidos no sistema e recebimento em dinheiro, cartão e Pix', 'Organização do salão e reposição do balcão'] },
        { cargo: 'Balconista (meio período)', onde: 'Padaria Central', quando: '01/2023 a 02/2024', itens: ['Atendimento no balcão e montagem de encomendas', 'Conferência da validade dos produtos expostos'] }],
      formacao: ['Ensino médio completo, 2022', 'Curso de atendimento ao cliente, 20 horas, 2023'],
      habilidades: 'Atendimento ao público, caixa, WhatsApp, trabalho em equipe, paciência.' },
    h2Colocar: 'O que colocar no currículo de atendente',
    colocar: [
      ['Na experiência', ['Tipo de lugar: loja, restaurante, farmácia ou clínica', 'Volume: quantos clientes por dia, mais ou menos', 'Por onde atendia: balcão, mesa, telefone ou WhatsApp', 'O que mais fazia: caixa, pedido, troca ou reposição']],
      ['Na disponibilidade', 'Muita vaga de atendente tem escala. Se você pode trabalhar à noite, no sábado ou no domingo, escreva isso no resumo.']],
    introChaves: 'Use só as que são verdade para você, com as mesmas palavras do anúncio:',
    chaves: ['atendimento ao público', 'atendimento ao cliente', 'operação de caixa', 'atendimento por WhatsApp', 'registro de pedidos', 'trabalho em equipe', 'boa comunicação', 'disponibilidade de horário'],
    erros: [
      ['Escrever só “atendimento ao cliente”', 'Todo candidato escreve isso. Diga onde, para quantas pessoas e o que você resolvia.'],
      ['Telefone errado ou sem WhatsApp', 'O contato para atendente costuma ser rápido. Confira o número duas vezes e deixe um que você olha todo dia.'],
      ['Colocar foto de festa ou selfie', 'Se for usar foto, escolha uma de rosto, com fundo liso e roupa simples.']],
    fecho: p => `Você responde perguntas sobre os lugares onde atendeu e a IA escreve do jeito que a vaga pede. Custa ${p}, uma vez só.`,
    faq: p => [
      ['O que escrever no objetivo de um currículo de atendente?', 'Uma linha com o nome da vaga: “Vaga de atendente em loja de roupas”. Não precisa de frase bonita.'],
      ['Nunca fui atendente. Posso me candidatar?', 'Pode. Conte situações em que você lidou com pessoas: venda por conta própria, ajuda em negócio da família, igreja ou evento.'],
      ['Quanto custa fazer o currículo no Vaga Certa?', `Custa ${p}, em pagamento único no Pix. Vêm 2 currículos em PDF, carta de apresentação e match com até 3 vagas.`],
      ['Currículo de atendente precisa de foto?', 'Só se a vaga pedir. O Vaga Certa entrega um modelo sem foto e outro com foto, se você enviar uma.']]
  },
  {
    url: V, link: 'Currículo de vendedor', vizinhos: [A, O, AD],
    titulo: 'Currículo de vendedor: exemplo pronto e o que colocar',
    desc: p => `Exemplo de currículo de vendedor, como mostrar metas e palavras-chave das vagas. Faça o seu com IA por ${p}, pagamento único no Pix.`,
    h1: 'Currículo de vendedor: exemplo e o que colocar',
    resposta: p => `O currículo de vendedor precisa mostrar o que você vendia e se batia a meta. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve para loja, venda externa e WhatsApp.`,
    h2Exemplo: 'Exemplo de currículo de vendedor',
    ex: { nome: 'Rafael Nunes', cargo: 'Vendedor', cidade: 'Campo Grande, MS',
      objetivo: 'Vaga de vendedor em loja de móveis, eletro ou calçados.',
      resumo: 'Vendedor com 4 anos de experiência em loja física e venda por WhatsApp. Acostumado a trabalhar com meta mensal, crediário e carteira de clientes.',
      exp: [
        { cargo: 'Vendedor', onde: 'Casa Nova Móveis', quando: '05/2023 a 11/2026', itens: ['Venda de móveis e eletrodomésticos no salão e pelo WhatsApp', 'Meta mensal batida em 9 dos 12 meses de 2025', 'Contato com clientes depois da entrega para oferecer novos produtos'] },
        { cargo: 'Vendedor de calçados', onde: 'Passo Leve Calçados', quando: '02/2022 a 04/2023', itens: ['Atendimento no salão e abertura de crediário', 'Montagem de vitrine e organização do estoque da seção'] }],
      formacao: ['Ensino médio completo, 2020', 'Curso de técnicas de venda, 30 horas, 2022'],
      habilidades: 'Negociação, fechamento de venda, crediário, pós-venda, redes sociais.' },
    h2Colocar: 'O que colocar no currículo de vendedor',
    colocar: [
      ['Números de venda', ['Meta: quantas vezes você bateu', 'Tamanho da carteira: quantos clientes você atendia', 'Destaques: melhor vendedor do mês, maior venda da seção', 'Não lembra o número exato? Fale do que você vendia e como, sem inventar']],
      ['Tipo de venda', 'Diga se era loja, porta a porta, telefone ou WhatsApp. Para vaga externa, coloque a categoria da CNH e se tem veículo próprio.']],
    introChaves: 'As empresas procuram por estas palavras. Use as que combinam com a sua história:',
    chaves: ['vendas', 'metas', 'negociação', 'prospecção de clientes', 'carteira de clientes', 'pós-venda', 'crediário', 'vendas por WhatsApp', 'CNH B'],
    erros: [
      ['Não falar de meta', 'Para quem contrata vendedor, meta é a primeira pergunta. Se você já trabalhou com meta, isso tem que estar no currículo.'],
      ['Inventar resultado', 'Na entrevista vão perguntar como você chegou no número. Um resultado menor e verdadeiro vale mais.'],
      ['Mandar o mesmo currículo para loja e para venda externa', 'São vagas diferentes. Na loja, destaque atendimento. Na externa, destaque rota, CNH e prospecção.']],
    fecho: p => `Conte o que você vendia e suas metas. A IA organiza tudo e destaca o que o gerente procura. Custa ${p}, uma vez só.`,
    faq: p => [
      ['Como mostrar resultado se eu não tenho os números?', 'Descreva o que dá para confirmar: produtos, tipo de cliente, se havia meta e se você treinou alguém. Não invente porcentagem.'],
      ['Venda por conta própria conta como experiência?', 'Conta. Coloque “Vendedor autônomo”, o que vendia, por onde vendia e o período.'],
      ['Preciso colocar CNH no currículo de vendedor?', 'Para vaga externa, sim, com a categoria. Para vaga de loja, só se o anúncio pedir.'],
      ['Quanto custa o currículo de vendedor no Vaga Certa?', `Custa ${p}, uma vez, no Pix. Inclui 2 PDFs, carta de apresentação e match com até 3 vagas. Não tem assinatura.`]]
  },
  {
    url: AD, link: 'Currículo de auxiliar administrativo', vizinhos: [R, A, E],
    titulo: 'Currículo de auxiliar administrativo: exemplo pronto',
    desc: p => `Exemplo de currículo de auxiliar administrativo, o que colocar e palavras-chave das vagas. Faça o seu com IA por ${p}, uma vez no Pix.`,
    h1: 'Currículo de auxiliar administrativo: exemplo e o que colocar',
    resposta: p => `O currículo de auxiliar administrativo mostra as rotinas e os programas que você conhece. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve com ou sem experiência.`,
    h2Exemplo: 'Exemplo de currículo de auxiliar administrativo',
    ex: { nome: 'Juliana Alves', cargo: 'Auxiliar administrativo', cidade: 'Três Lagoas, MS',
      objetivo: 'Vaga de auxiliar administrativo.',
      resumo: 'Auxiliar administrativo com 3 anos de experiência em documentos, planilhas e atendimento a fornecedores. Excel intermediário e prática com emissão de nota fiscal.',
      exp: [
        { cargo: 'Auxiliar administrativo', onde: 'Transportadora Rota Sul', quando: '08/2023 a 12/2026', itens: ['Controle de contas a pagar e a receber em planilha', 'Emissão de notas fiscais e arquivo de documentos', 'Atendimento a fornecedores por telefone e e-mail'] },
        { cargo: 'Auxiliar de escritório', onde: 'Contabilidade Modelo', quando: '02/2022 a 07/2023', itens: ['Digitalização e organização dos documentos dos clientes', 'Agendamento de reuniões e recepção'] }],
      formacao: ['Técnico em Administração, 2022', 'Curso de Excel intermediário, 40 horas, 2023'],
      habilidades: 'Excel, Word, emissão de nota fiscal, arquivo, organização, atendimento por e-mail.' },
    h2Colocar: 'O que colocar no currículo de auxiliar administrativo',
    colocar: [
      ['Rotinas que você fez', ['Documentos: arquivar, digitalizar, conferir contrato', 'Financeiro: nota fiscal, boleto, contas a pagar e a receber', 'Contato: telefone, e-mail, fornecedor e cliente', 'Apoio: agenda, compras de escritório e controle de ponto']],
      ['Programas e nível', 'Escreva o nome e o nível: “Excel básico”, “Excel intermediário”. Se você usou um sistema da empresa, coloque o nome dele.']],
    introChaves: 'Muitas empresas filtram currículos por palavra. Estas aparecem bastante:',
    chaves: ['rotinas administrativas', 'pacote Office', 'Excel', 'contas a pagar e a receber', 'emissão de notas fiscais', 'arquivo e organização de documentos', 'atendimento telefônico', 'controle de planilhas'],
    erros: [
      ['Escrever “Excel avançado” sem saber', 'Muita vaga tem teste. Coloque o nível real e o que você faz: soma, filtro, PROCV ou tabela dinâmica.'],
      ['Erro de português', 'Essa vaga envolve escrever e-mail e documento. Um erro no currículo pesa mais aqui do que em outros cargos.'],
      ['Currículo de 3 páginas', 'Uma página resolve. Deixe os últimos empregos e os cursos que têm a ver com a vaga.']],
    fecho: p => `Você marca o que já fez no escritório e a IA transforma em um texto profissional, sem erro de português. Custa ${p}, uma vez só.`,
    faq: p => [
      ['Preciso de curso técnico para ser auxiliar administrativo?', 'Nem sempre. Muitas vagas pedem ensino médio e informática. Curso de Excel e de rotinas administrativas ajuda.'],
      ['Como fazer o currículo sem experiência em escritório?', 'Destaque informática, organização e qualquer tarefa parecida: controlar o caixa de um comércio, cuidar de planilha ou atender telefone.'],
      ['Auxiliar e assistente administrativo são a mesma coisa?', 'São parecidos. O assistente costuma ter mais responsabilidade. Use no currículo o nome que está no anúncio.'],
      ['Quanto custa fazer no Vaga Certa?', `Custa ${p}, em pagamento único no Pix, com 2 currículos em PDF, carta e match com até 3 vagas.`]]
  },
  {
    url: R, link: 'Currículo de recepcionista', vizinhos: [AD, A, P],
    titulo: 'Currículo de recepcionista: exemplo e o que colocar',
    desc: p => `Exemplo de currículo de recepcionista para clínica, hotel e escritório, com palavras-chave. Faça o seu com IA por ${p}, uma vez no Pix.`,
    h1: 'Currículo de recepcionista: exemplo e o que colocar',
    resposta: p => `O currículo de recepcionista mostra que você recebe bem, cuida da agenda e atende telefone. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve para clínica, hotel e escritório.`,
    h2Exemplo: 'Exemplo de currículo de recepcionista',
    ex: { nome: 'Patrícia Gomes', cargo: 'Recepcionista', cidade: 'Dourados, MS',
      objetivo: 'Vaga de recepcionista em clínica ou consultório.',
      resumo: 'Recepcionista com 3 anos de experiência em clínica. Prática com agenda, cadastro de pacientes, convênios e atendimento por telefone e WhatsApp.',
      exp: [
        { cargo: 'Recepcionista', onde: 'Clínica Vida Leve', quando: '04/2023 a 11/2026', itens: ['Agendamento e confirmação de cerca de 40 consultas por dia', 'Cadastro de pacientes e conferência de guias de convênio', 'Recebimento de pagamentos e fechamento do caixa da recepção'] },
        { cargo: 'Recepcionista (temporário)', onde: 'Academia Movimento', quando: '09/2022 a 03/2023', itens: ['Recepção de alunos e matrícula no sistema', 'Atendimento por telefone e redes sociais'] }],
      formacao: ['Ensino médio completo, 2021', 'Curso de recepção em saúde, 60 horas, 2022'],
      habilidades: 'Agenda, telefone, WhatsApp, cadastro em sistema, organização, simpatia.' },
    h2Colocar: 'O que colocar no currículo de recepcionista',
    colocar: [
      ['Em clínica e consultório', ['Agendamento e confirmação de consulta', 'Cadastro de paciente e guia de convênio', 'Sigilo com os dados das pessoas']],
      ['Em hotel', ['Entrada e saída de hóspedes', 'Reservas e fechamento de conta', 'Turno da noite e idioma, se você fala algum']],
      ['Em escritório, escola e academia', ['Recepção de visitantes e entregas', 'Telefone, e-mail e agenda de salas', 'Matrícula e recebimento de mensalidade']]],
    introChaves: 'Copie do anúncio as que você realmente faz:',
    chaves: ['recepção', 'agendamento', 'atendimento telefônico', 'cadastro de clientes', 'convênios médicos', 'controle de agenda', 'pacote Office', 'boa comunicação', 'organização'],
    erros: [
      ['Não dizer em que tipo de recepção trabalhou', 'Recepção de hotel é diferente de recepção de clínica. Diga o lugar e o que você fazia lá.'],
      ['Esquecer os sistemas', 'Se você já usou agenda no computador ou sistema de cadastro, escreva. Isso mostra que você aprende o deles rápido.'],
      ['E-mail com apelido', 'Recepção é a cara da empresa. Use um e-mail com seu nome e sobrenome.']],
    fecho: p => `Escolha a vaga de recepcionista no quiz, conte onde já trabalhou e a IA escreve o resto. Custa ${p}, uma vez só.`,
    faq: p => [
      ['Recepcionista precisa saber inglês?', 'Na maioria das clínicas e escritórios, não. Em hotel, ajuda bastante. Só coloque se você consegue conversar.'],
      ['O que colocar se nunca trabalhei em recepção?', 'Mostre atendimento ao público, telefone, organização e informática. Quem trabalhou em loja ou caixa já tem parte do que a vaga pede.'],
      ['Precisa de foto no currículo de recepcionista?', 'Só se o anúncio pedir. O Vaga Certa entrega um PDF simples e outro com foto, se você enviar uma.'],
      ['Qual é o preço do currículo no Vaga Certa?', `${p}, uma vez, no Pix. Você recebe 2 PDFs, carta de apresentação e match com até 3 vagas, sem assinatura.`]]
  },
  {
    url: O, link: 'Currículo de operador de loja', vizinhos: [E, V, A],
    titulo: 'Currículo de operador de loja: exemplo e palavras-chave',
    desc: p => `Exemplo de currículo de operador de loja, com reposição, caixa e escala. Faça o seu com IA por ${p}, pagamento único no Pix, sem assinatura.`,
    h1: 'Currículo de operador de loja: exemplo e palavras-chave',
    resposta: p => `O currículo de operador de loja mostra reposição, atendimento e a escala que você aceita. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve para mercado, atacado e farmácia.`,
    h2Exemplo: 'Exemplo de currículo de operador de loja',
    ex: { nome: 'Diego Martins', cargo: 'Operador de loja', cidade: 'Campo Grande, MS',
      objetivo: 'Vaga de operador de loja em supermercado ou atacado.',
      resumo: 'Operador de loja com 2 anos de experiência em supermercado. Prática com reposição, controle de validade, preço na gôndola e apoio no caixa. Disponível para escala 6x1.',
      exp: [
        { cargo: 'Operador de loja', onde: 'Supermercado Bom Preço', quando: '06/2024 a 11/2026', itens: ['Reposição das seções de mercearia e bebidas', 'Troca de etiquetas de preço e controle de validade', 'Atendimento ao cliente e apoio no caixa em dias de movimento'] },
        { cargo: 'Repositor (temporário)', onde: 'Atacado União', quando: '11/2023 a 01/2024', itens: ['Abastecimento das gôndolas no período de fim de ano', 'Descarga e organização do depósito'] }],
      formacao: ['Ensino médio completo, 2023', 'Curso de operador de caixa, 20 horas, 2024'],
      habilidades: 'Reposição, organização, atendimento, caixa, agilidade, trabalho em equipe.' },
    h2Colocar: 'O que colocar no currículo de operador de loja',
    colocar: [
      ['Tarefas da loja', ['Reposição: quais seções você abastecia', 'Preço e validade: etiqueta, troca e retirada de vencidos', 'Caixa: se já operou, mesmo só para ajudar', 'Depósito: descarga, conferência e uso de paleteira']],
      ['Escala e horário', 'Escreva a escala que você aceita, como 6x1, e se pode trabalhar em domingo e feriado. Em supermercado, isso conta muito.']],
    introChaves: 'São as palavras que aparecem nos anúncios de supermercado e atacado:',
    chaves: ['reposição de mercadorias', 'organização de gôndolas', 'controle de validade', 'precificação', 'atendimento ao cliente', 'operação de caixa', 'inventário', 'escala 6x1'],
    erros: [
      ['Colocar só “serviços gerais”', 'Quem lê não sabe o que você fez. Troque por tarefas: repor, etiquetar, conferir e atender.'],
      ['Não informar o horário', 'Se a loja precisa de alguém no fim de semana e você não diz nada, outro candidato passa na frente.'],
      ['Esconder trabalho temporário', 'Trabalho de fim de ano conta. Coloque com o período e escreva “temporário”.']],
    fecho: p => `Conte em quais seções você já trabalhou e qual escala aceita. A IA monta o currículo com as palavras da vaga. Custa ${p}, uma vez só.`,
    faq: p => [
      ['O que faz um operador de loja?', 'Repõe produtos, organiza a seção, confere preço e validade, atende clientes e, em algumas lojas, ajuda no caixa.'],
      ['Operador de loja e repositor são a mesma coisa?', 'São parecidos. O repositor cuida mais da mercadoria. O operador de loja também atende e pode ir para o caixa.'],
      ['Dá para conseguir a vaga sem experiência?', 'Dá. Muitas lojas treinam. Mostre disposição, horário livre e qualquer trabalho com organização ou atendimento.'],
      ['Quanto custa o currículo no Vaga Certa?', `${p}, em pagamento único no Pix. Inclui 2 currículos em PDF, carta de apresentação e match com até 3 vagas.`]]
  },
  {
    url: P, link: 'Currículo para primeiro emprego', vizinhos: [A, O, AD],
    titulo: 'Currículo para primeiro emprego: exemplo sem experiência',
    desc: p => `O que colocar no currículo no lugar da experiência, com exemplo para primeiro emprego. Faça o seu com IA por ${p}, uma vez no Pix.`,
    h1: 'Currículo para primeiro emprego: o que colocar sem experiência',
    resposta: p => `Sem experiência, coloque cursos, bicos, ajuda na família e projetos da escola. O Vaga Certa escreve o seu currículo com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. É para primeiro emprego e jovem aprendiz.`,
    h2Exemplo: 'Exemplo de currículo para primeiro emprego',
    ex: { nome: 'Lucas Ferreira', cargo: 'Primeiro emprego', cidade: 'Dourados, MS',
      objetivo: 'Primeiro emprego como atendente ou auxiliar de loja.',
      resumo: 'Estudante do 3º ano do ensino médio, à noite. Já ajudei na lanchonete da família e organizei eventos da escola. Livre durante o dia e aos sábados.',
      tituloExp: 'Atividades e projetos',
      exp: [
        { cargo: 'Ajuda no negócio da família', onde: 'Lanchonete', quando: '2025 a 2026', itens: ['Atendimento no balcão e anotação de pedidos nos fins de semana', 'Recebimento em dinheiro e Pix'] },
        { cargo: 'Organização da feira de ciências', onde: 'Escola estadual', quando: '2025', itens: ['Divisão de tarefas em um grupo de 6 pessoas', 'Apresentação do projeto para os visitantes'] }],
      formacao: ['Ensino médio, 3º ano, à noite', 'Curso de informática básica, 40 horas, 2025'],
      habilidades: 'Informática básica, comunicação, pontualidade, facilidade para aprender.' },
    h2Colocar: 'O que colocar no lugar da experiência',
    colocar: [
      ['Trabalho sem carteira também conta', ['Bico: entrega, babá, capina, festa', 'Ajuda em comércio da família', 'Venda pela internet ou de porta em porta', 'Voluntariado em igreja, ONG ou evento']],
      ['Escola e cursos', ['Ano que está cursando e o turno', 'Cursos grátis pela internet, com a carga horária', 'Projetos, monitoria, grêmio e time da escola']],
      ['O que você sabe fazer', 'Diga com um exemplo: “uso Excel para controlar os gastos de casa” convence mais que “sou proativo”.']],
    introChaves: 'Vagas de primeiro emprego e jovem aprendiz costumam pedir:',
    chaves: ['ensino médio', 'informática básica', 'boa comunicação', 'pontualidade', 'vontade de aprender', 'trabalho em equipe', 'disponibilidade de horário', 'jovem aprendiz'],
    erros: [
      ['Deixar o espaço da experiência vazio', 'Troque o título por “Atividades e projetos” e conte o que você já fez. O espaço vazio passa a ideia de que falta algo.'],
      ['Inventar emprego', 'A empresa pode ligar para conferir. Quem procura primeiro emprego não precisa fingir experiência.'],
      ['Colocar CPF, RG e nome dos pais', 'Não precisa e é um risco. Informe nome, cidade, telefone e e-mail. Documento, só depois de contratado.']],
    fecho: p => `O quiz pergunta sobre escola, cursos e bicos, e a IA escreve sem inventar nada. Custa ${p}, uma vez só.`,
    faq: p => [
      ['Como fazer um currículo sem nenhuma experiência?', 'Comece pelo objetivo, depois escola e cursos, e use uma parte de “Atividades e projetos” para bicos, ajuda em casa e trabalhos da escola.'],
      ['Preciso de carteira assinada para colocar um trabalho?', 'Não. Escreva o que você fez, onde e quando. Só não diga que foi registrado se não foi.'],
      ['Tenho menos de 18 anos. Posso usar o Vaga Certa?', 'Pode, com o conhecimento e o acompanhamento de um responsável.'],
      ['Quanto custa o currículo de primeiro emprego?', `Custa ${p}, uma vez, no Pix. Vêm 2 currículos em PDF, carta de apresentação e match com até 3 vagas.`]]
  },
  {
    url: E, link: 'Currículo de auxiliar de estoque', vizinhos: [O, AD, P],
    titulo: 'Currículo de auxiliar de estoque: exemplo e o que pôr',
    desc: p => `Exemplo de currículo de auxiliar de estoque, com conferência, separação e inventário. Faça o seu com IA por ${p}, uma vez no Pix.`,
    h1: 'Currículo de auxiliar de estoque: exemplo e palavras-chave',
    resposta: p => `O currículo de auxiliar de estoque mostra conferência, separação e inventário. O Vaga Certa escreve o seu com IA por <b>${p}, pagamento único no Pix</b>, com 2 PDFs, carta e match. Serve para depósito, loja e indústria.`,
    h2Exemplo: 'Exemplo de currículo de auxiliar de estoque',
    ex: { nome: 'Marcos Teixeira', cargo: 'Auxiliar de estoque', cidade: 'Campo Grande, MS',
      objetivo: 'Vaga de auxiliar de estoque ou almoxarifado.',
      resumo: 'Auxiliar de estoque com 3 anos de experiência em distribuidora. Prática com conferência de nota, separação de pedidos e inventário. Uso coletor de dados e paleteira.',
      exp: [
        { cargo: 'Auxiliar de estoque', onde: 'Distribuidora Pantanal', quando: '07/2023 a 12/2026', itens: ['Recebimento e conferência de mercadoria com a nota fiscal', 'Separação de cerca de 60 pedidos por dia com coletor de dados', 'Participação no inventário mensal'] },
        { cargo: 'Ajudante de depósito', onde: 'Material de Construção Forte', quando: '01/2022 a 06/2023', itens: ['Carga, descarga e organização do depósito', 'Entrega de material no balcão'] }],
      formacao: ['Ensino médio completo, 2021', 'Curso de controle de estoque, 30 horas, 2023'],
      habilidades: 'Conferência, separação, inventário, coletor de dados, paleteira, organização.' },
    h2Colocar: 'O que colocar no currículo de auxiliar de estoque',
    colocar: [
      ['Etapas em que você trabalhou', ['Recebimento: descarga e conferência com a nota', 'Armazenagem: endereço, validade e organização', 'Separação e expedição: quantos pedidos por dia', 'Inventário: mensal, geral ou por seção']],
      ['Equipamentos e cursos', 'Coletor de dados, paleteira e sistema de estoque valem uma linha própria. Empilhadeira, só se você tem o curso, com o ano.']],
    introChaves: 'Vagas de estoque usam termos bem parecidos. Veja quais você já faz:',
    chaves: ['controle de estoque', 'conferência de mercadorias', 'separação de pedidos', 'expedição', 'inventário', 'recebimento de mercadorias', 'coletor de dados', 'paleteira', 'almoxarifado'],
    erros: [
      ['Escrever só “carga e descarga”', 'Isso mostra força, mas não mostra controle. Inclua conferência, nota fiscal, separação e inventário, se você fez.'],
      ['Dizer que opera empilhadeira sem ter curso', 'A empresa vai pedir o certificado. Se você não tem, escreva que tem interesse em fazer.'],
      ['Não citar o sistema', 'Se você já deu entrada e saída no computador ou no coletor, conte. É o que separa o ajudante do auxiliar.']],
    fecho: p => `Conte o que você fazia no depósito e a IA usa os termos certos da área. Custa ${p}, uma vez só.`,
    faq: p => [
      ['Auxiliar de estoque e estoquista são a mesma coisa?', 'Na prática, são muito parecidos. Use no currículo o nome que está no anúncio da vaga.'],
      ['Precisa de curso para trabalhar no estoque?', 'Para começar, em geral não. Curso de controle de estoque, Excel ou empilhadeira ajuda a passar na frente.'],
      ['Trabalhei só como repositor. Serve?', 'Serve. Fale da contagem de produtos, da validade e da organização do depósito, que também são rotina de estoque.'],
      ['Quanto custa fazer o currículo no Vaga Certa?', `Custa ${p}, uma vez só, no Pix. Você recebe 2 PDFs, carta de apresentação e match com até 3 vagas.`]]
  }
].map(pagina);
