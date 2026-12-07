import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { CONFIG_SCHEMA_URL } from './constants.js';
import { fileSchema } from './schema.js';

// Runs after tsc: the published schema is generated from the same zod schema
// the panel validates with, so editors and the panel can never disagree.
const jsonSchema = {
  ...z.toJSONSchema(fileSchema, { io: 'input', unrepresentable: 'any' }),
  $id: CONFIG_SCHEMA_URL,
  title: 'berth.json',
  description: 'Berth config as code. Docs: https://yassinos-coder.github.io/berth/guides/config-as-code',
};

const target = fileURLToPath(new URL('./berth.schema.json', import.meta.url));
writeFileSync(target, `${JSON.stringify(jsonSchema, null, 2)}\n`);
