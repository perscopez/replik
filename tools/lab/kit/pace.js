// Injected into a lab copy only (by `pace`): notes when the page last changed and when its main part first had something.
(() => { const P = window.__pace = { last: 0, first: 0 };
  new MutationObserver(list => { const t = performance.now(); P.last = t; if (!P.first && list.some(m => m.target.id === 'main' && m.addedNodes.length)) P.first = t; }).observe(document, { childList: true, subtree: true, characterData: true }); })();
