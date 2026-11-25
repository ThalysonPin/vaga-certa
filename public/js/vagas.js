/* Catálogo de vagas usado pelo quiz (navegador) e pelo gerador local (Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VC_VAGAS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VAGAS = [
    { id: 'aux-adm', nome: 'Auxiliar administrativo', chaves: ['pacote office', 'excel', 'word', 'organização', 'atendimento ao público', 'arquivo', 'informática', 'comunicação', 'digitação'] },
    { id: 'recepcao', nome: 'Recepcionista', chaves: ['atendimento ao público', 'comunicação', 'telefone', 'organização', 'simpatia', 'informática', 'agenda', 'paciência'] },
    { id: 'atendente', nome: 'Atendente', chaves: ['atendimento ao público', 'comunicação', 'paciência', 'trabalho em equipe', 'simpatia', 'vendas'] },
    { id: 'vendedor', nome: 'Vendedor(a)', chaves: ['vendas', 'atendimento ao público', 'comunicação', 'negociação', 'metas', 'proatividade', 'redes sociais'] },
    { id: 'caixa', nome: 'Operador(a) de caixa', chaves: ['caixa', 'atendimento ao público', 'atenção', 'matemática', 'pontualidade', 'honestidade', 'organização'] },
    { id: 'repositor', nome: 'Repositor(a) / Estoquista', chaves: ['estoque', 'organização', 'reposição', 'trabalho em equipe', 'agilidade', 'pontualidade'] },
    { id: 'producao', nome: 'Auxiliar de produção', chaves: ['produção', 'trabalho em equipe', 'agilidade', 'segurança do trabalho', 'pontualidade', 'disposição', 'escala'] },
    { id: 'logistica', nome: 'Auxiliar de logística', chaves: ['estoque', 'logística', 'conferência', 'organização', 'empilhadeira', 'informática', 'trabalho em equipe'] },
    { id: 'motorista', nome: 'Motorista', chaves: ['cnh', 'direção', 'pontualidade', 'responsabilidade', 'rotas', 'entregas'] },
    { id: 'limpeza', nome: 'Auxiliar de limpeza', chaves: ['limpeza', 'organização', 'pontualidade', 'disposição', 'responsabilidade', 'produtos de limpeza'] },
    { id: 'cozinha', nome: 'Cozinheiro(a) / Auxiliar de cozinha', chaves: ['cozinha', 'higiene', 'agilidade', 'trabalho em equipe', 'organização', 'manipulação de alimentos'] },
    { id: 'enfermagem', nome: 'Técnico(a) de enfermagem', chaves: ['enfermagem', 'coren', 'cuidado', 'paciência', 'atenção', 'trabalho em equipe', 'escala'] },
    { id: 'financeiro', nome: 'Assistente financeiro', chaves: ['excel', 'financeiro', 'contas a pagar', 'contas a receber', 'organização', 'matemática', 'pacote office'] },
    { id: 'telemarketing', nome: 'Telemarketing / SAC', chaves: ['comunicação', 'atendimento ao público', 'telefone', 'paciência', 'informática', 'digitação', 'vendas'] },
    { id: 'aprendiz', nome: 'Jovem aprendiz / Estágio', chaves: ['aprender rápido', 'proatividade', 'informática', 'pontualidade', 'comunicação', 'organização'] }
  ];

  var HABILIDADES = [
    'Pacote Office', 'Excel', 'Informática básica', 'Digitação', 'Atendimento ao público',
    'Vendas', 'Caixa', 'Estoque', 'Redes sociais', 'Telefone e e-mail', 'Cozinha',
    'Limpeza e organização', 'Direção (CNH)', 'Empilhadeira', 'Manipulação de alimentos',
    'Primeiros socorros', 'Cuidado com pessoas'
  ];

  var COMPETENCIAS = [
    'Pontualidade', 'Comunicação', 'Trabalho em equipe', 'Organização', 'Proatividade',
    'Paciência', 'Aprender rápido', 'Responsabilidade', 'Liderança', 'Honestidade',
    'Atenção aos detalhes', 'Calma sob pressão', 'Simpatia', 'Criatividade', 'Disposição'
  ];

  return { VAGAS: VAGAS, HABILIDADES: HABILIDADES, COMPETENCIAS: COMPETENCIAS };
});
