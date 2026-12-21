import test from 'node:test';
import assert from 'node:assert/strict';
import { communicationTemplates, renderCommunication } from '../features/race/model.mjs';

const edition = { id: 'edition', name: 'Course test', date: '2027-03-06' };
const volunteer = { id: 'volunteer', firstName: 'Camille' };
const link = 'https://example.test/mission';
const state = {
  editions: [edition],
  posts: [{ id: 'post', editionId: edition.id, name: 'Carrefour du Bois' }],
  assignments: [{ id: 'assignment', editionId: edition.id, postId: 'post', volunteerId: volunteer.id, status: 'validated' }],
  raceOperations: { [edition.id]: { attendance: { assignment: { status: 'absent' } } } },
};
const terrain = { id: 'section', name: 'Balisage du coteau', terrainVolunteerId: volunteer.id, status: 'to_mark' };

for (const template of communicationTemplates.filter(({ id }) => ['briefing', 'reminder'].includes(id))) {
  test(`${template.title} includes terrain duties after a post absence`, () => {
    const message = renderCommunication(template, {
      ...state, operations: { [edition.id]: { markingSections: [terrain] } },
    }, edition.id, volunteer, link, 'L’équipe');

    assert.ok(message.text.includes(terrain.name));
    assert.ok(message.text.includes(link));
    assert.doesNotMatch(message.text, /Carrefour du Bois|Votre absence est enregistrée/);
  });

  test(`${template.title} retains the absence notice when no duty remains`, () => {
    const message = renderCommunication(template, {
      ...state, operations: { [edition.id]: { markingSections: [{ ...terrain, terrainVolunteerId: 'someone-else' }] } },
    }, edition.id, volunteer, link, 'L’équipe');

    assert.match(message.subject, /Absence signalée/);
    assert.match(message.text, /Votre absence est enregistrée pour toutes vos missions/);
    assert.ok(!message.text.includes(link));
  });
}
