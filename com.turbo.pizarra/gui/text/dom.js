// The editor's DOM and the text object (pizarra-frontend.md, section 11).
// Plain text only in step 3: what is typed or pasted becomes a string.

// The string an editor div holds. innerText keeps the new lines the person typed.
export function readEditor(div) {
  return (div.innerText || '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
}

export function writeEditor(div, s) {
  div.textContent = s;
}

// Paste as plain text, whatever the clipboard holds.
export function pastePlain(e) {
  e.preventDefault();
  const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
  document.execCommand('insertText', false, text.replace(/\r\n?/g, '\n'));
}
