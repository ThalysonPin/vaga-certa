// Passa pela primeira parte do quiz (o plano) e para na tela do nome.
// Devolve o que foi visto no caminho, para os testes conferirem.
export async function passarPlano(pg, { vagas = ['Auxiliar administrativo'] } = {}) {
  const seen = {};
  const next = async () => { await pg.click('#next'); await pg.waitForTimeout(220); };
  await pg.waitForSelector('[data-key=prazo]'); seen.count = await pg.textContent('#count');
  await next();                                                     // prazo (3 meses)
  await pg.waitForSelector('[data-key=entrevistas]'); await next(); // entrevistas (3)
  await pg.click('label:has-text("Nunca tive um currículo")');      // obstáculo: avança sozinho
  await pg.waitForSelector('.qcompare', { timeout: 3000 }); seen.auto = true; await next();
  await pg.waitForSelector('[name=cidade]'); seen.cidadeAuto = await pg.getAttribute('[name=cidade]', 'autocomplete');
  await pg.waitForTimeout(150); seen.cidade = await pg.inputValue('[name=cidade]');
  if (!seen.cidade) await pg.fill('[name=cidade]', 'Dourados, MS');
  await next();
  for (const v of vagas) await pg.click(`label.chip:has-text("${v}")`);
  await next();                                                     // cargo
  await pg.waitForSelector('input[name="setores[]"]'); await next();
  await pg.click('label:has-text("Primeiro emprego")');             // nível: avança sozinho
  await pg.waitForSelector('input[name=tipo]'); await next();       // tipo já marcado
  await pg.waitForSelector('input[name=modelo]'); await next();
  await pg.waitForSelector('[data-key=salMin]'); await next();
  await pg.click('label:has-text("Conseguir mais entrevistas")');   // objetivo: avança sozinho
  await pg.waitForSelector('.qsum'); await next();                  // Gerar plano
  await pg.waitForSelector('.qplan', { timeout: 8000 }); seen.plano = await pg.textContent('.qplan h1');
  await next();
  await pg.waitForSelector('[name=nome]');
  return seen;
}
