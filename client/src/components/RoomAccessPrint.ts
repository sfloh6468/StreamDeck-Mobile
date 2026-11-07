export type RoomQrCard = { roomNumber: string; url: string; qr: string };

export async function printRoomQrSheets(hotelName: string, cards: RoomQrCard[], paper: "A4" | "Letter") {
  if (!cards.length) throw new Error("Select rooms to print.");
  const frame = document.createElement("iframe");
  frame.title = "Room QR sheets";
  frame.style.cssText = "position:fixed;width:1px;height:1px;left:-10000px;top:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const win = frame.contentWindow!;
  const cleanup = () => frame.remove();
  try {
    doc.title = `${hotelName} · Room QR sheets`;
    const style = doc.createElement("style");
    style.textContent = `@page{size:${paper};margin:10mm}*{box-sizing:border-box}body{margin:0;color:#000;background:#fff;font:11px Arial,sans-serif}.sheet{width:190mm;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,78mm);gap:3mm;break-after:page}.sheet:last-child{break-after:auto}.card{border:1px dashed #999;padding:3mm;text-align:center;break-inside:avoid;overflow:hidden}h1{font-size:15px;margin:0 0 1mm;overflow-wrap:anywhere}h2{font-size:11px;margin:0;overflow-wrap:anywhere}img{display:block;width:42mm;height:42mm;margin:1mm auto}p{margin:1mm 0;overflow-wrap:anywhere;font-size:9px}`;
    doc.head.appendChild(style);
    const images: HTMLImageElement[] = [];
    let sheet: HTMLElement;
    cards.forEach((card, i) => {
      if (i % 6 === 0) { sheet = doc.createElement("section"); sheet.className = "sheet"; doc.body.appendChild(sheet); }
      const article = doc.createElement("article");
      article.className = "card";
      for (const [tag, text] of [["h2", hotelName], ["h1", `Room ${card.roomNumber}`]]) {
        const node = doc.createElement(tag); node.textContent = text; article.appendChild(node);
      }
      const image = doc.createElement("img");
      image.alt = `Room ${card.roomNumber} QR`; image.src = card.qr; article.appendChild(image); images.push(image);
      for (const text of ["Scan to sign in. Ask reception for your guest name and password.", card.url]) {
        const node = doc.createElement("p"); node.textContent = text; article.appendChild(node);
      }
      sheet!.appendChild(article);
    });
    await Promise.all(images.map(image => image.decode()));
    win.addEventListener("afterprint", cleanup, { once: true });
    win.focus(); win.print();
    window.setTimeout(cleanup, 60000);
    return cleanup;
  } catch (error) { cleanup(); throw error; }
}

export function printRoomAccess({ title, lines, qr }: { title: string; lines: string[]; qr?: string }) {
  // Destination checks belong in the staff UI, never on the print critical path.
  // Offline or pending checks must not prevent printing a locally generated QR.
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
