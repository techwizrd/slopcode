// @ts-check

(function initContentObserver(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeContentObserver = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  const NODE_TYPE_ELEMENT = 1;
  const NODE_TYPE_TEXT = 3;
  const NODE_TYPE_DOCUMENT_FRAGMENT = 11;

  function isQueueableNode(node) {
    if (!node) {
      return false;
    }

    return (
      node.nodeType === NODE_TYPE_TEXT ||
      node.nodeType === NODE_TYPE_ELEMENT ||
      node.nodeType === NODE_TYPE_DOCUMENT_FRAGMENT
    );
  }

  function shouldQueueCharacterDataNode(node, selfUpdatedTextNodes, shouldCheckText) {
    if (!node || node.nodeType !== NODE_TYPE_TEXT) {
      return false;
    }

    if (selfUpdatedTextNodes && selfUpdatedTextNodes.has(node)) {
      selfUpdatedTextNodes.delete(node);
      return false;
    }

    const value = typeof node.nodeValue === "string" ? node.nodeValue : "";
    return shouldCheckText(value);
  }

  function collectMutationNodes(mutations, options, outputSet) {
    const selfUpdatedTextNodes = options.selfUpdatedTextNodes;
    const shouldCheckText = options.shouldCheckText;
    const output = outputSet || new Set();

    if (outputSet && typeof outputSet.clear === "function") {
      outputSet.clear();
    }

    for (let i = 0; i < mutations.length; i += 1) {
      const mutation = mutations[i];

      if (mutation.type === "characterData") {
        if (shouldQueueCharacterDataNode(mutation.target, selfUpdatedTextNodes, shouldCheckText)) {
          output.add(mutation.target);
        }
        continue;
      }

      for (let j = 0; j < mutation.addedNodes.length; j += 1) {
        const node = mutation.addedNodes[j];
        if (isQueueableNode(node)) {
          output.add(node);
        }
      }
    }

    return output;
  }

  return {
    collectMutationNodes: collectMutationNodes
  };
});
