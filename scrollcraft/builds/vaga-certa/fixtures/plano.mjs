// Etapa de vaga e cidade, comum aos dois caminhos.
export async function passarPlano(pg, { vagas = ['Auxiliar administrativo'] } = {}) {
  await pg.waitForSelector('[name=cidade]');
  const count = await pg.textContent('#count');
  const cidadeAuto = await pg.getAttribute('[name=cidade]', 'autocomplete');
  for (const v of vagas) await pg.click(`label.chip:has-text("${v}")`);
  if (!await pg.inputValue('[name=cidade]')) await pg.fill('[name=cidade]', 'Dourados, MS');
  await pg.click('#next');
  await pg.waitForSelector('[name=nome]');
  return { count, cidadeAuto };
}
