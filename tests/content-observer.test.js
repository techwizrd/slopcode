// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");
const contentObserver = require("../src/content-observer.js");

test("collectMutationNodes ignores self-updated characterData nodes", () => {
  const textNode = { nodeType: 3, nodeValue: "vibecode" };
  const selfUpdatedTextNodes = new Set([textNode]);

  const nodes = contentObserver.collectMutationNodes(
    [{ type: "characterData", target: textNode, addedNodes: [] }],
    {
      selfUpdatedTextNodes,
      shouldCheckText: (value) => value.indexOf("vibe") >= 0
    }
  );

  assert.deepEqual(Array.from(nodes), []);
  assert.equal(selfUpdatedTextNodes.has(textNode), false);
});

test("collectMutationNodes filters characterData with shouldCheckText", () => {
  const includeNode = { nodeType: 3, nodeValue: "vibecoding" };
  const skipNode = { nodeType: 3, nodeValue: "plain text" };

  const nodes = contentObserver.collectMutationNodes(
    [
      { type: "characterData", target: includeNode, addedNodes: [] },
      { type: "characterData", target: skipNode, addedNodes: [] }
    ],
    {
      selfUpdatedTextNodes: new Set(),
      shouldCheckText: (value) => value.indexOf("vibe") >= 0
    }
  );

  assert.deepEqual(Array.from(nodes), [includeNode]);
});

test("collectMutationNodes queues only supported added node types and dedupes", () => {
  const textNode = { nodeType: 3, nodeValue: "x" };
  const elementNode = { nodeType: 1 };
  const fragmentNode = { nodeType: 11 };
  const commentNode = { nodeType: 8 };

  const nodes = contentObserver.collectMutationNodes(
    [
      { type: "childList", target: null, addedNodes: [textNode, commentNode, elementNode] },
      { type: "childList", target: null, addedNodes: [textNode, fragmentNode] }
    ],
    {
      selfUpdatedTextNodes: new Set(),
      shouldCheckText: () => true
    }
  );

  assert.deepEqual(Array.from(nodes), [textNode, elementNode, fragmentNode]);
});
