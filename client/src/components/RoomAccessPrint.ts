export function printRoomAccess({ title, lines, qr }: { title: string; lines: string[]; qr?: string }) {
  // DOM text nodes keep guest names and room numbers out of HTML interpolation.
  const frame = document.createElement("iframe");
  frame.title = "Room access print preview";
  frame.style.cssText = "position:fixed;width:1px;height:1px;left:-10000px;top:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); throw new Error("Printing is not available in this browser."); }
  doc.title = title;
  const style = doc.createElement("style");
  style.textContent = "body{font:16px system-ui,sans-serif;padding:32px;color:#18181b;background:#fafafa;max-width:560px;margin:auto}h1{font-size:24px}p{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}img{width:280px;max-width:100%}@page{margin:16mm}";
  doc.head.appendChild(style);
  const heading = doc.createElement("h1");
  heading.textContent = title;
  doc.body.appendChild(heading);
  lines.forEach(line => {
    const p = doc.createElement("p");
    p.textContent = line;
    doc.body.appendChild(p);
  });
  const cleanup = () => frame.remove();
  win.addEventListener("afterprint", cleanup, { once: true });
  const startPrint = () => {
    try { win.focus(); win.print(); } finally {
      // Browser implementations without afterprint must not retain credentials.
      window.setTimeout(cleanup, 60000);
    }
  };
  if (qr) {
    const image = doc.createElement("img");
    image.alt = "Permanent room QR";
    image.onload = startPrint;
    image.onerror = cleanup;
    image.src = qr;
    doc.body.appendChild(image);
  } else {
    startPrint();
  }
  return cleanup;
}
