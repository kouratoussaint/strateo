import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { validateAiResponse, type ContractContext } from '../../../../supabase/functions/_shared/ai/contract.ts';
import { SYSTEM_PROMPT } from '../../../../supabase/functions/_shared/ai/prompt-text.ts';
import { readJson, readText } from './helpers.ts';

const schema = readJson<object>('prompts/response.schema.json');
const ajv = new Ajv2020({ allErrors: true, strict: true });
const schemaValid = ajv.compile(schema);
const fixtures = readJson<{ context: ContractContext; cases: { id: string; response: unknown; valid: boolean; semantic?: boolean }[] }>(
  'tests/fixtures/ai/contract-cases.json',
);

describe('contrat de réponse de l’IA', () => {
  it('le prompt système embarqué est identique à prompts/system.md', () => {
    expect(SYSTEM_PROMPT).toBe(readText('prompts/system.md'));
  });

  it('l’exemple du kit respecte le contrat', () => {
    const example = readJson<unknown>('prompts/response.example.json');
    expect(schemaValid(example), JSON.stringify(schemaValid.errors)).toBe(true);
    expect(validateAiResponse(example, { criteria: ['PROFILE_004'], evidenceIds: ['fixture_1'] }).ok).toBe(true);
  });

  for (const c of fixtures.cases) {
    it(`${c.id} : ${c.valid ? 'accepté' : 'rejeté'}`, () => {
      expect(validateAiResponse(c.response, fixtures.context).ok).toBe(c.valid);
      // Le schéma JSON (structure) et le validateur embarqué doivent concorder hors règles contextuelles.
      if (c.semantic !== true) expect(schemaValid(c.response)).toBe(c.valid);
      expect(validateAiResponse(JSON.stringify(c.response), fixtures.context).ok).toBe(c.valid);
    });
  }

  it('JSON illisible ou non objet : rejet', () => {
    expect(validateAiResponse('{"criteria": [', fixtures.context).ok).toBe(false);
    expect(validateAiResponse('[]', fixtures.context).ok).toBe(false);
    expect(validateAiResponse(null, fixtures.context).ok).toBe(false);
  });
});
