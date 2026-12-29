/** Attachment: move an overlay to <body> so scrollable/transformed parents never clip it. */
export function portal(node: HTMLElement) {
  // Menus opened from a native modal must live inside its top layer, otherwise the dialog backdrop covers them.
  const host = document.querySelector('dialog[open]') ?? document.body;
  host.appendChild(node);
  return () => {
    node.remove();
  };
}
