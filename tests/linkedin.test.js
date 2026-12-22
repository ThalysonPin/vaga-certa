'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { limpo, abrir, nosTextos } = require('../lib/linkedin');
const P = 'linkedin.com/in/maria-silva-a0575444b';

test('link do LinkedIn sai curto, sem UTM nem outro rastreio', () => {
  for (const s of [
    `https://www.${P}?utm_source=share_via&utm_content=profile&utm_medium=member_ios`,
    `https://www.${P}/?utm_source=share&utm_campaign=share_via&utm_content=profile&utm_medium=android_app`,
    `http://br.${P}/pt?trk=people-guest`, `https://m.${P}/`, `www.${P}#sobre`, P, `HTTPS://WWW.LinkedIn.com/IN/maria-silva-a0575444b?UTM_SOURCE=x`,
    `https://www.linkedin.com/mwlite/in/maria-silva-a0575444b`, `Veja o meu perfil: https://www.${P}?utm_source=x.`, `/in/maria-silva-a0575444b/`, `  in/maria-silva-a0575444b?utm_source=x `
  ]) assert.equal(limpo(s), P, s);
  assert.equal(limpo('https://www.linkedin.com/profile/view?id=123&trk=x'), 'linkedin.com/profile/view?id=123');
  assert.equal(limpo('https://lnkd.in/dAbC12?trk=x'), 'lnkd.in/dAbC12');
  assert.equal(limpo('https://site.com/p?utm_source=x&id=2&utm_medium=y'), 'https://site.com/p?id=2');
  for (const s of ['', null, undefined]) assert.equal(limpo(s), '');
  assert.equal(limpo('Maria Silva'), 'Maria Silva');
  assert.equal(limpo(limpo(`https://www.${P}?utm_source=x`)), P);
});
test('o painel só abre endereço do LinkedIn', () => {
  assert.equal(abrir(`https://www.${P}?utm_source=x`), `https://www.${P}`);
  for (const s of ['', 'Maria Silva', 'linkedin.com', 'https://notlinkedin.com/in/x', 'https://linkedin.com.golpe.com/in/x', 'javascript:alert(1)//', 'https://site.com/p']) assert.equal(abrir(s), '', s);
});
test('links no meio dos textos do currículo também são limpos', () => {
  const cv = { resumo: `Perfil em https://www.${P}?utm_source=share. Por que eu? Falo inglês.`, adicionais: [`LinkedIn: www.${P}/?utm_medium=ios`, 'Site: site.com/a?utm_source=x', 'CNH B'], n: 3, nada: null };
  assert.deepEqual(nosTextos(cv), { resumo: `Perfil em ${P}. Por que eu? Falo inglês.`, adicionais: [`LinkedIn: ${P}`, 'Site: site.com/a', 'CNH B'], n: 3, nada: null });
});
