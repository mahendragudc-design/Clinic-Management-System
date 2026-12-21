export type DocumentMode = 'download' | 'view' | 'print';
export interface DocumentBrand { name: string; address?: string; contactMobile?: string; contactEmail?: string; logo?: string }
export type DocumentField = [label: string, value: string];
interface DocumentTable { columns: string[]; widths: number[]; rows: string[][] }
export interface ClinicalDocument {
  brand: DocumentBrand;
  title: string;
  filename: string;
  fields?: DocumentField[];
  tables?: DocumentTable[];
  totals?: DocumentField[];
  qr?: { png: string; caption: string };
  signature?: string;
  footer?: string;
}
export const documentMoney = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(amount);

let websiteLogo: Promise<string> | undefined;

function defaultDocumentLogo(): Promise<string> {
  websiteLogo ??= (async () => {
    const image = new Image();
    image.src = '/icons/heart-pulse.svg';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 12, 12, 136, 136);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = '#008c95';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  })().catch(error => { websiteLogo = undefined; throw error; });
  return websiteLogo;
}

export async function renderClinicalDocument(model: ClinicalDocument, mode: DocumentMode = 'download', target?: Window | null) {
  const preview = mode === 'download' ? null : target ?? window.open('about:blank', '_blank');
  if (mode !== 'download' && !preview) throw new Error('Allow popups to open the document preview.');
  if (preview) preview.opener = null;
  try {
    const content = JSON.stringify(model);
    const scripts = [
      { pattern: /[\u0900-\u097f]/, family: 'Noto Sans Devanagari', sample: 'क्लिनिक' },
      { pattern: /[\u0a80-\u0aff]/, family: 'Noto Sans Gujarati', sample: 'ક્લિનિક' },
    ];
    await Promise.all(scripts.filter(script => script.pattern.test(content)).flatMap(script =>
      [400, 700].map(weight => document.fonts.load(weight + ' 16px "' + script.family + '"', script.sample))));
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
    let logo = model.brand.logo;
    try {
      if (!logo?.startsWith('data:image/png;base64,')) logo = await defaultDocumentLogo();
      pdf.getImageProperties(logo);
    } catch {
      logo = await defaultDocumentLogo();
    }
    const documentLogo = logo;
    const teal = '#008080';
    const navy = '#14263b';
    const left = 22, right = 195, bottom = 272;
    let y = 0;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    const unicode = /[^\u0020-\u007e\u00a0-\u00ff]/;
    function font(size: number, bold: boolean) {
      pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
      context.font = (bold ? '700 ' : '400 ') + size * 5 + 'px "Noto Sans Devanagari", "Noto Sans Gujarati", Arial, "Nirmala UI", sans-serif';
    }
    function width(text: string) {
      return unicode.test(text) ? context.measureText(text).width * 25.4 / 360 : pdf.getTextWidth(text);
    }
    function wrap(text: string, max: number): string[] {
      return text.split(/\r?\n/).flatMap(paragraph => {
        const lines: string[] = [];
        let line = '';
        const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        for (const word of paragraph.split(/\s+/)) {
          const joined = line ? line + ' ' + word : word;
          if (width(joined) <= max) { line = joined; continue; }
          if (line) lines.push(line);
          line = '';
          for (const {segment} of segmenter.segment(word)) {
            if (line && width(line + segment) > max) { lines.push(line); line = ''; }
            line += segment;
          }
        }
        return [...lines, line];
      });
    }
    function ink(text: string, x: number, baseline: number, size = 10, bold = false, color = navy) {
      if (!text) return;
      font(size, bold);
      pdf.setTextColor(color);
      if (!unicode.test(text)) { pdf.text(text, x, baseline); return; }
      // Browser shaping preserves Indic conjuncts and the rupee symbol.
      const pixels = context.measureText(text);
      const ascent = Math.ceil(Math.max(size * 5, pixels.actualBoundingBoxAscent));
      canvas.width = Math.ceil(pixels.width) + 12;
      canvas.height = ascent + Math.ceil(Math.max(size * 2, pixels.actualBoundingBoxDescent)) + 8;
      font(size, bold);
      context.fillStyle = color;
      context.textBaseline = 'alphabetic';
      context.fillText(text, 3, ascent);
      const scale = 25.4 / 360;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x - 3 * scale, baseline - ascent * scale,
        canvas.width * scale, canvas.height * scale);
    }
    function page(first = false) {
      if (!first) pdf.addPage();
      pdf.setFillColor(teal).rect(13, 14, 2.5, 268, 'F');
      ink(model.title, left, 23, first ? 20 : 13, true, teal);
      y = first ? 32 : 31;
      font(12, true);
      for (const line of wrap(model.brand.name, first ? 139 : right - left)) {
        ink(line, left, y, 12, true);
        y += 5;
      }
      if (first) {
        const image = pdf.getImageProperties(documentLogo);
        const ratio = Math.min(23 / image.width, 20 / image.height);
        pdf.addImage(documentLogo, 'PNG', right - image.width * ratio, 28, image.width * ratio, image.height * ratio);
      }
      if (first) {
        for (const value of [model.brand.address, model.brand.contactMobile, model.brand.contactEmail]) {
          if (!value) continue;
          font(9, false);
          for (const line of wrap(value, 140)) { ink(line, left, y, 9); y += 4.5; }
        }
        y = Math.max(y, 50);
      }
      pdf.setDrawColor(teal).setLineWidth(.25).line(left, y, right, y);
      y += 7;
    }
    function fields(entries: DocumentField[], total = false) {
      const start = total ? 107 : left;
      const valueX = total ? 148 : 74;
      for (const [label, value] of entries) {
        font(9, true);
        const labels = wrap(label, valueX - start - 3);
        font(10, total);
        const values = wrap(value, right - valueX);
        for (let i = 0; i < Math.max(labels.length, values.length); i++) {
          if (y + 6 > bottom) page();
          ink(labels[i] ?? '', start, y, 9, true);
          ink(values[i] ?? '', valueX, y, 10, total);
          y += 5.5;
        }
        y += 1;
      }
      y += 3;
    }
    function table(data: DocumentTable) {
      const rowLines = (row: string[], bold = false) => {
        font(9, bold);
        return data.widths.map((w, i) => wrap(row[i] ?? '', w - 5));
      };
      const draw = (cells: string[][], offset: number, count: number, header = false) => {
        const height = 4 + count * 5;
        let x = left;
        for (let i = 0; i < data.widths.length; i++) {
          const w = data.widths[i];
          pdf.setDrawColor(teal).setLineWidth(.16);
          if (header) pdf.setFillColor('#EAF6F5');
          pdf.rect(x, y, w, height, header ? 'FD' : 'S');
          cells[i].slice(offset, offset + count).forEach((line, n) => ink(line, x + 2.5, y + 5 + n * 5, 9, header));
          x += w;
        }
        y += height;
      };
      const header = rowLines(data.columns, true);
      const headerCount = Math.max(...header.map(cell => cell.length));
      const heading = () => draw(header, 0, headerCount, true);
      if (y + 13 + headerCount * 5 > bottom) page();
      heading();
      for (const row of data.rows) {
        const cells = rowLines(row);
        const lines = Math.max(...cells.map(cell => cell.length));
        const rowHeight = 4 + lines * 5;
        if (y + rowHeight > bottom && rowHeight <= 205) {
          page();
          heading();
        }
        for (let offset = 0; offset < lines;) {
          const available = Math.floor((bottom - y - 4) / 5);
          if (available < 1) { page(); heading(); continue; }
          const count = Math.min(lines - offset, available);
          draw(cells, offset, count);
          offset += count;
        }
      }
      y += 8;
    }

    page(true);
    fields(model.fields ?? []);
    if (model.qr) {
      if (y + 68 > bottom) page();
      const size = 52;
      pdf.addImage(model.qr.png, 'PNG', left, y, size, size);
      y += size + 5;
      ink(model.qr.caption, left, y, 9);
      y += 7;
    }
    for (const data of model.tables ?? []) if (data.rows.length) table(data);
    fields(model.totals ?? [], true);
    if (model.signature || model.footer) {
      const closingHeight = (model.signature ? 19 : 0) + (model.footer ? 6 : 0);
      if (y + closingHeight > bottom) page();
      if (model.signature) {
        y += 9;
        pdf.setDrawColor(teal).line(130, y, right, y);
        ink(model.signature, 130, y + 5, 9, true);
        y += 10;
      }
      if (model.footer) ink(model.footer, left, y + 5, 10, true, teal);
    }
    const count = pdf.getNumberOfPages();
    for (let n = 1; n <= count; n++) {
      pdf.setPage(n).setDrawColor(teal).line(left, 279, right, 279);
      ink(model.title, left, 286, 9);
      pdf.setFontSize(9).text(n + ' / ' + count, right, 286, { align: 'right' });
    }
    pdf.setProperties({ title: model.title + ' | ' + model.filename });
    if (mode === 'print') pdf.autoPrint();
    if (preview) {
      const url = URL.createObjectURL(pdf.output('blob'));
      preview.location.replace(url);
      setTimeout(() => URL.revokeObjectURL(url), 600_000);
    } else pdf.save(model.filename + '.pdf');
  } catch (error) {
    preview?.close();
    throw error;
  }
}


