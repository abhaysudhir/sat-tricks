import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogEntry, catalogPage, normalizeSubcategory, readCatalog, visibleTrick } from '../server/catalog.js';

const row = {
  id: 'db-only', trick_name: 'Old title', subject: 'English Reading & Writing',
  category: 'Standard English Conventions', subcategory: 'Structure',
  is_premium: true, is_spoiler: true, title: 'Video', source_link: 'original',
  timestamp_link: 'private-url', timestamp: '1:00',
};

test('aliases cover the old English and Math labels without modifying stored rows', () => {
  assert.equal(catalogEntry(row).subject, 'English');
  assert.equal(catalogEntry(row).subcategory, 'Form, Structure, and Sense');
  assert.equal(normalizeSubcategory('Lines/angles/triangles'), 'Lines, angles, and triangles');
  assert.equal(normalizeSubcategory('Two-variable data (models/scatterplots)'), 'Two-variable data: Models and scatterplots');
  assert.equal(row.subcategory, 'Structure');
  assert.equal(normalizeSubcategory('Circles'), 'Circles');
});

test('free videos remain visible, missing entitlements fail closed', () => {
  assert.equal(visibleTrick({ ...row, is_premium: false }, false).timestamp_link, 'private-url');
  assert.equal(visibleTrick({ ...row, timestamp_link: null }, true).timestamp_link, 'original');
  for (const premium of [null, undefined, true, 0, 'false']) {
    const result = visibleTrick({ ...row, is_premium: premium }, false);
    assert.deepEqual(Object.keys(result).sort(), ['category', 'is_spoiler', 'locked', 'subcategory', 'subject', 'trick_name']);
    assert.equal(result.locked, true);
  }
});

test('a replacement video and note are only visible to entitled users on both data paths', async () => {
  const lesson = { source_link: 'new', timestamp_link: 'timed', lesson: 'Test note', is_premium: false };
  const original = { ...row, alternate_lesson: lesson };
  const projected = catalogEntry(original);
  assert.equal(projected.lesson, 'Test note');
  assert.equal(projected.timestamp_link, 'timed');
  assert.equal(projected.is_premium, true);
  assert.equal(projected.id, undefined);
  assert.equal(original.timestamp_link, 'private-url');
  assert.deepEqual(catalogEntry(projected), projected);
  for (const live of [true, false]) {
    const result = await readCatalog(async () => {
      if (!live) throw new Error('Paused');
      return [projected];
    }, async () => JSON.parse(JSON.stringify([projected])));
    assert.equal(result.source, live ? 'supabase' : 'snapshot');
    const guest = visibleTrick(result.rows[0], false);
    assert.ok(guest.locked);
    for (const field of ['lesson','timestamp_link','source_link','title','alternate_lesson']) {
      assert.equal(field in guest, false);
    }
    assert.equal(visibleTrick(result.rows[0], true).lesson, 'Test note');
  }
});

test('no healthy data source never becomes a successful empty library', async () => {
  assert.equal((await readCatalog(async () => [], async () => [row])).source, 'snapshot');
  await assert.rejects(readCatalog(async () => { throw new Error('Paused'); }, async () => []), /unavailable/);
  await assert.rejects(readCatalog(async () => { throw new Error('Paused'); }, async () => null), /unavailable/);
});

test('catalog pages cover all entries once, including offset without limit', () => {
  const items = Array.from({ length: 166 }, (_, i) => i);
  const pages = [0,30,60,90,120,150].flatMap(offset => catalogPage(items, { offset, limit: '30' }));
  assert.deepEqual(pages, items);
  assert.deepEqual(catalogPage(items,{ offset:'164' }),[164,165]);
  assert.deepEqual(catalogPage(items,{ offset:'-7', limit:'2' }),[0,1]);
  assert.deepEqual(catalogPage(items,{ offset:'700', limit:1 }),[]);
});
