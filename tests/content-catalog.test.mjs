import test from 'node:test';
import assert from 'node:assert/strict';
import * as startup from '../shared/survival-engine/dist/startup.js';
import { createTranslator } from '../shared/survival-engine/dist/translation.js';
import { message, renderItemHelpDescriptions } from '../shared/survival-engine/dist/i18n/messages.js';
import { term } from '../shared/survival-engine/dist/terminology.js';

test('a new visit loads managed terms, dialogue, item help and startup in a third language', async () => {
  const view = { location: { search: '?lang=fr' }, localStorage: { getItem: () => null } };
  const publication = { languages: {fr: 'Français'}, translations: {
    fr: {'term:item.wood':'Bois', 'help:wood':'Du {term:item.wood}', 'linCen.cup.opening':'Bonjour', 'ui.startup.starting':'Chargement'},
    'zh-Hans': {'term:item.fur':'绒皮'},
  }};
  await startup.loadPublishedContent(async () => publication);
  try {
    const locale = startup.readLocale(view);
    assert.equal(locale, 'fr');
    assert.equal(createTranslator(locale)('wood'), 'Bois');
    assert.equal(renderItemHelpDescriptions(locale).wood, 'Du Bois');
    assert.equal(message(locale, 'linCen.cup.opening'), 'Bonjour');
    assert.equal(startup.startupMessage(locale, 'ui.startup.starting'), 'Chargement');
    assert.equal(term('item.fur', locale), '绒皮');
  } finally { await startup.loadPublishedContent(async () => { throw Error('offline'); }); }
  assert.equal(startup.readLocale(view), 'zh-Hans');
  assert.equal(createTranslator('en')('wood'), 'scrap wood');
});
