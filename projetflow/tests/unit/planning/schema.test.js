import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEPENDENCY_TYPES, MAX_LAG_DAYS } from '../../../src/modules/planning/dependency-service.js';
import { CONSTRAINTS, KINDS, MAX_DURATION_DAYS, MODES } from '../../../src/modules/planning/task-model.js';
import { PRIORITIES, codesOf } from '../../../src/modules/projects/project-model.js';
import { DATA_FILES } from '../../../src/data/files.js';

const schema = JSON.parse(await readFile(new URL('../../../src/data/schemas/tasks.schema.json', import.meta.url), 'utf8'));
const { task, dependency, constraint, milestone, baseline } = schema.$defs;

test('le schéma de tasks.json documente le même modèle que le code', () => {
  assert.deepEqual(dependency.properties.type.enum, [...DEPENDENCY_TYPES]);
  assert.equal(dependency.properties.lagDays.maximum, MAX_LAG_DAYS);
  assert.deepEqual(
    constraint.properties.type.enum,
    CONSTRAINTS.map((c) => c.code),
  );
  assert.deepEqual(task.properties.kind.enum, [...KINDS]);
  assert.deepEqual(
    task.properties.mode.enum,
    MODES.map((m) => m.code),
  );
  assert.deepEqual(task.properties.priority.enum, codesOf(PRIORITIES));
  assert.equal(task.properties.durationDays.maximum, MAX_DURATION_DAYS);
  const collections = Object.keys(schema.properties).filter((key) => schema.properties[key].type === 'array');
  assert.deepEqual(collections.sort(), [...DATA_FILES.tasks.collections].sort());
  assert.ok(milestone.properties.dependencies && baseline.properties.milestones);
});
