/**
 * Stands in for `mermaid` in the component fixture. A diagram is rendered only
 * when the page calls `window.__mermaidRelease()`, so the frame drawn before it
 * can be measured.
 */

declare global {
  interface Window {
    __mermaidRelease?: () => void;
    __mermaidPending?: () => number;
  }
}

const waiting: Array<() => void> = [];

window.__mermaidRelease = () => {
  for (const release of waiting.splice(0)) release();
};
window.__mermaidPending = () => waiting.length;

const mermaid = {
  initialize: () => {},
  parse: async () => true,
  run: async () => {},
  render: (id: string) =>
    new Promise<{ svg: string }>((resolve) => {
      waiting.push(() =>
        resolve({
          svg: `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" width="240" height="60" viewBox="0 0 240 60"><rect width="240" height="60" fill="#888"/></svg>`,
        }),
      );
    }),
};

export default mermaid;
