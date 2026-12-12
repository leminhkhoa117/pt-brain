import test from 'node:test';
import assert from 'node:assert/strict';
import { createFilterRegistry } from './filters.js';

class FakeNode {
  constructor(tagName) {
    this.tagName = tagName;
    this.attributes = {};
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.removed = false;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((item) => item !== child);
    child.parentNode = null;
    return child;
  }

  remove() {
    this.removed = true;
    if (this.parentNode) this.parentNode.removeChild(this);
  }
}

class FakeDocument {
  constructor() {
    this.body = new FakeNode('body');
  }

  createElementNS(_namespace, tagName) {
    return new FakeNode(tagName);
  }
}

const filterSpec = {
  width: 200,
  height: 100,
  map: 'data:image/png;base64,abc',
  scale: 100,
  dispersion: 0,
};

test('registry chia sẻ một filter cho cùng key và chỉ xoá khi hết ref', () => {
  const doc = new FakeDocument();
  const registry = createFilterRegistry(doc);

  const first = registry.acquire('a', filterSpec);
  const second = registry.acquire('a', filterSpec);
  assert.equal(first, second);
  assert.equal(registry.size, 1);
  assert.equal(doc.body.children.length, 1);

  const svg = doc.body.children[0];
  const defs = svg.children[0];
  assert.equal(defs.children.length, 1);
  assert.equal(defs.children[0].tagName, 'filter');

  assert.equal(registry.release('a'), false);
  assert.equal(defs.children.length, 1);

  assert.equal(registry.release('a'), true);
  assert.equal(defs.children.length, 0);
  assert.equal(registry.size, 0);
});

test('filter đơn có feImage + feDisplacementMap đúng geometry', () => {
  const doc = new FakeDocument();
  const registry = createFilterRegistry(doc);
  const id = registry.acquire('single', filterSpec);
  const filter = doc.body.children[0].children[0].children[0];

  assert.equal(filter.attributes.id, id);
  assert.equal(filter.attributes.width, '200');
  assert.equal(filter.attributes.filterUnits, 'userSpaceOnUse');
  assert.equal(filter.attributes['color-interpolation-filters'], 'sRGB');

  const [image, displacement] = filter.children;
  assert.equal(image.tagName, 'feImage');
  assert.equal(image.attributes.href, filterSpec.map);
  assert.equal(image.attributes.preserveAspectRatio, 'none');
  assert.equal(displacement.attributes.xChannelSelector, 'R');
  assert.equal(displacement.attributes.scale, '100');
});

test('dispersion > 0 tạo 3 pass R/G/B và blend screen', () => {
  const doc = new FakeDocument();
  const registry = createFilterRegistry(doc);
  registry.acquire('rgb', { ...filterSpec, dispersion: 0.1 });
  const filter = doc.body.children[0].children[0].children[0];

  const displacements = filter.children.filter((node) => node.tagName === 'feDisplacementMap');
  const matrices = filter.children.filter((node) => node.tagName === 'feColorMatrix');
  const blends = filter.children.filter((node) => node.tagName === 'feBlend');

  assert.equal(displacements.length, 3);
  assert.deepEqual(
    displacements.map((node) => Math.round(Number(node.attributes.scale))),
    [90, 100, 110],
  );
  assert.equal(matrices.length, 3);
  assert.ok(matrices[0].attributes.values.startsWith('1 0 0'));
  assert.ok(matrices[1].attributes.values.startsWith('0 0 0 0 0  0 1'));
  assert.ok(matrices[2].attributes.values.startsWith('0 0 0 0 0  0 0 0 0 0  0 0 1'));
  assert.equal(blends.length, 2);
  assert.equal(blends[0].attributes.mode, 'screen');
  assert.equal(blends[1].attributes.in2, 'b');
});
