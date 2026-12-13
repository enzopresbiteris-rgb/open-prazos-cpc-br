import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scanPublicationText } from '../scripts/hygiene.mjs';

const root = new URL('../', import.meta.url);

test('CLI scripts/hygiene.mjs aprova 100% da arvore com zero ocorrencias', () => {
  const script = fileURLToPath(new URL('scripts/hygiene.mjs', root));
  const res = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /0 ocorrencias/);
});

test('scanPublicationText bloqueia travessoes, aspas curvas, PII, caminhos locais, segredos e termos privados opcionais', (t) => {
  const enDash = String.fromCodePoint(0x2013);
  const emDash = String.fromCodePoint(0x2014);
  const leftCurly = String.fromCodePoint(0x201c);
  assert.ok(scanPublicationText(`A ${enDash} B`, 'README.md').includes('travessao Unicode literal'));
  assert.ok(scanPublicationText(`A ${emDash} B`, 'README.md').includes('travessao Unicode literal'));
  assert.ok(scanPublicationText(`${leftCurly}texto`, 'README.md').includes('aspas curvas tipograficas'));
  assert.ok(scanPublicationText('\\' + 'u' + '2014', 'src/prazos.mjs').includes('travessao Unicode representado fora de teste'));
  assert.ok(scanPublicationText(['111', '222', '333'].join('.') + '-44', 'docs/a.md').includes('CPF ou CNPJ formatado'));
  assert.ok(scanPublicationText(['C:', '\\', 'Users', '\\', 'demo'].join(''), 'docs/a.md').includes('caminho absoluto local'));
  assert.ok(scanPublicationText('ghp_' + 'a'.repeat(30), 'docs/a.md').includes('token de provedor'));
  assert.ok(scanPublicationText('texto limpo', ['segredo', '.', 'sqlite'].join('')).includes('arquivo local sensivel'));
  assert.ok(scanPublicationText(['ficticio', '@', 'externo', '.org'].join(''), 'docs/a.md').includes('endereco de e-mail fora dos contatos aprovados'));
  assert.deepEqual(scanPublicationText('Contato: enzopresbiteris@adv.oabsp.org.br', 'README.md'), []);

  const tmpDir = mkdtempSync(join(tmpdir(), 'prazos-private-terms-'));
  t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
  const termsPath = join(tmpDir, 'private-terms.txt');
  writeFileSync(termsPath, '# comentario\ntermo-sigiloso-sintetico\n/projeto-alfa-(?:interno|privado)/i\n', 'utf8');
  assert.deepEqual(scanPublicationText('texto com termo-sigiloso-sintetico', 'docs/a.md'), []);
  assert.ok(
    scanPublicationText('texto com termo-sigiloso-sintetico', 'docs/a.md', { privateTermsFile: termsPath })
      .includes('termo privado configurado'),
  );
  assert.ok(
    scanPublicationText('nota sobre Projeto-Alfa-Interno', 'docs/a.md', { privateTermsFile: termsPath })
      .includes('termo privado configurado'),
  );

  // A11: PUBLICATION_PRIVATE_TERMS_FILE inexistente ou invalido deve falhar fechado (exit 1)
  const script = fileURLToPath(new URL('scripts/hygiene.mjs', root));
  const missingRes = spawnSync(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, PUBLICATION_PRIVATE_TERMS_FILE: join(tmpDir, 'inexistente.txt') },
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(missingRes.status, 1);
  assert.match(missingRes.stderr, /PUBLICATION_PRIVATE_TERMS_FILE/);

  const badRegexPath = join(tmpDir, 'bad-regex.txt');
  writeFileSync(badRegexPath, '/[unclosed/i\n', 'utf8');
  const badRegexRes = spawnSync(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, PUBLICATION_PRIVATE_TERMS_FILE: badRegexPath },
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(badRegexRes.status, 1);
});
