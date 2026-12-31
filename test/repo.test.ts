import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo, ValidationError } from '../src/server/repo.ts';

function freshRepo() {
  return createRepo(openDatabase(':memory:'));
}

test('first run seeds one folder per niche', () => {
  const repo = freshRepo();
  assert.deepEqual(
    repo.listFolders().map((f) => f.name),
    ['Health & Supplements', 'Pet Supplies'],
  );
});

test('folders nest, rename, archive and refuse cycles', () => {
  const repo = freshRepo();
  const health = repo.listFolders()[0];
  const gut = repo.createFolder({ name: 'Gut competitors', parentId: health.id });
  const deep = repo.createFolder({ name: 'Probiotic gummies', parentId: gut.id });
  assert.equal(gut.parentId, health.id);

  repo.updateFolder(gut.id, { name: 'Gut brands', archived: true });
  const updated = repo.listFolders().find((f) => f.id === gut.id)!;
  assert.equal(updated.name, 'Gut brands');
  assert.equal(updated.archived, true);

  assert.throws(() => repo.updateFolder(health.id, { parentId: deep.id }), ValidationError);
  assert.throws(() => repo.updateFolder(gut.id, { parentId: gut.id }), ValidationError);
  assert.throws(() => repo.createFolder({ name: '   ' }), ValidationError);
});

test('creating an ad stores details, tags and folders', () => {
  const repo = freshRepo();
  const pets = repo.listFolders()[1];
  const ad = repo.createItem({
    type: 'ad',
    title: 'Senior dog joint chew - before/after hook',
    url: 'https://www.facebook.com/ads/library/?id=123',
    niche: 2,
    rating: 4,
    notes: 'Strong vet-authority angle',
    tags: ['Dog-Joint', 'dog-joint', ' calming '],
    folderIds: [pets.id],
    details: { platform: 'meta', format: 'video', countries: ['us', 'GB'], cta: 'Shop now' },
  });

  assert.equal(ad.type, 'ad');
  assert.deepEqual(ad.tags, ['calming', 'dog-joint']);
  assert.deepEqual(ad.folderIds, [pets.id]);
  assert.deepEqual(ad.details, { platform: 'meta', format: 'video', countries: ['US', 'GB'], cta: 'Shop now' });
  assert.deepEqual(repo.getItem(ad.id), ad);
  assert.equal(repo.listFolders()[1].itemCount, 1);
});

test('shop title and domain come from the URL when left blank', () => {
  const repo = freshRepo();
  const shop = repo.createItem({ type: 'shop', url: 'https://www.example-pets.com/collections/all' });
  assert.equal(shop.title, 'example-pets.com');
  assert.equal(shop.details.domain, 'example-pets.com');
});

test('invalid input is rejected', () => {
  const repo = freshRepo();
  assert.throws(() => repo.createItem({ type: 'banner' as never, title: 'x' }), ValidationError);
  assert.throws(() => repo.createItem({ type: 'ad', title: '' }), ValidationError);
  assert.throws(() => repo.createItem({ type: 'ad', title: 'x', rating: 9 }), ValidationError);
  assert.throws(() => repo.createItem({ type: 'ad', title: 'x', url: 'javascript:alert(1)' }), ValidationError);
  assert.throws(() => repo.createItem({ type: 'ad', title: 'x', folderIds: [999] }), ValidationError);
  assert.throws(
    () => repo.createItem({ type: 'product', title: 'x', details: { price: -1 } }),
    ValidationError,
  );
});

test('details keep only the fields that belong to the item type', () => {
  const repo = freshRepo();
  const product = repo.createItem({
    type: 'product',
    title: 'Liver detox capsules',
    details: { price: 39.95, currency: 'usd', shopDomain: 'shop.example', platform: 'meta' },
  });
  assert.deepEqual(product.details, { price: 39.95, currency: 'USD', shopDomain: 'shop.example' });
});

test('listing filters by folder (with sub-folders), type, niche, tag and text', () => {
  const repo = freshRepo();
  const [health, pets] = repo.listFolders();
  const sub = repo.createFolder({ name: 'Sleep', parentId: health.id });

  const a = repo.createItem({ type: 'ad', title: 'Magnesium sleep ad', niche: 1, tags: ['sleep'], folderIds: [sub.id] });
  const b = repo.createItem({ type: 'shop', title: 'Calm Paws', niche: 2, tags: ['calming'], folderIds: [pets.id] });
  const c = repo.createItem({ type: 'product', title: 'Gut gummies', niche: 1, notes: 'great bundle offer' });

  const ids = (filter: Parameters<typeof repo.listItems>[0]) => repo.listItems(filter).map((i) => i.id).sort();

  assert.deepEqual(ids({}), [a.id, b.id, c.id]);
  assert.deepEqual(ids({ folderId: health.id }), [a.id]);
  assert.deepEqual(ids({ type: 'shop' }), [b.id]);
  assert.deepEqual(ids({ niche: 1 }), [a.id, c.id]);
  assert.deepEqual(ids({ tag: 'calming' }), [b.id]);
  assert.deepEqual(ids({ q: 'BUNDLE' }), [c.id]);
});

test('sorting by rating puts unrated items last', () => {
  const repo = freshRepo();
  repo.createItem({ type: 'ad', title: 'unrated' });
  repo.createItem({ type: 'ad', title: 'three', rating: 3 });
  repo.createItem({ type: 'ad', title: 'five', rating: 5 });
  assert.deepEqual(repo.listItems({ sort: 'rating' }).map((i) => i.title), ['five', 'three', 'unrated']);
  assert.deepEqual(repo.listItems({ sort: 'title' }).map((i) => i.title), ['five', 'three', 'unrated']);
});

test('updating replaces tags and folders only when given', () => {
  const repo = freshRepo();
  const [health, pets] = repo.listFolders();
  const item = repo.createItem({ type: 'ad', title: 'x', tags: ['joint'], folderIds: [health.id] });

  const renamed = repo.updateItem(item.id, { title: 'y', rating: null });
  assert.equal(renamed.title, 'y');
  assert.deepEqual(renamed.tags, ['joint']);
  assert.deepEqual(renamed.folderIds, [health.id]);

  const moved = repo.updateItem(item.id, { tags: [], folderIds: [pets.id] });
  assert.deepEqual(moved.tags, []);
  assert.deepEqual(moved.folderIds, [pets.id]);
});

test('deleting a folder keeps its items; deleting an item removes it everywhere', () => {
  const repo = freshRepo();
  const [health] = repo.listFolders();
  const item = repo.createItem({ type: 'ad', title: 'keep me', folderIds: [health.id], tags: ['sleep'] });

  repo.deleteFolder(health.id);
  assert.deepEqual(repo.getItem(item.id)?.folderIds, []);

  repo.deleteItem(item.id);
  assert.equal(repo.getItem(item.id), null);
  assert.deepEqual(repo.listTags(), []);
});

test('tag counts', () => {
  const repo = freshRepo();
  repo.createItem({ type: 'ad', title: '1', tags: ['joint', 'gummies'] });
  repo.createItem({ type: 'ad', title: '2', tags: ['joint'] });
  assert.deepEqual(repo.listTags(), [
    { tag: 'joint', count: 2 },
    { tag: 'gummies', count: 1 },
  ]);
});

test('counts other items that use the same image', () => {
  const repo = freshRepo();
  const one = repo.createItem({ type: 'ad', title: '1', imageUrl: '/uploads/a.jpg' });
  repo.createItem({ type: 'ad', title: '2', imageUrl: '/uploads/a.jpg' });
  assert.equal(repo.countImageUses('/uploads/a.jpg'), 2);
  repo.deleteItem(one.id);
  assert.equal(repo.countImageUses('/uploads/a.jpg'), 1);
});
