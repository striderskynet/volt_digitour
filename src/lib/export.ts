import type { Project } from './types';
import { diagramBounds } from './domain/geometry';
import { panelBounds } from './domain/panels';
import { bomRows, inventoryStats, networkNodes, csvCell } from './domain/bom';
import { catalogName, definitionOf, catalogDescription, categoryName, categoryOf } from './domain/catalog';
import { getLanguage, locale, t } from './i18n.svelte';
import { escapeHtml, fmtNumber, formatDate } from './utils';

export type ExportKind = 'schematic' | 'panel';

function exportSuffix(kind: ExportKind): string {
  const spanish = getLanguage() === 'es';
  return kind === 'panel' ? (spanish ? 'tablero' : 'panel') : (spanish ? 'esquema' : 'diagram');
}

export function fileStem(project: Pick<Project, 'name'>): string {
  return (
    project.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 90) || 'installation'
  );
}

export function downloadBlob(content: Blob | string, filename: string, mime: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20_000);
}

export function downloadProjectJson(project: Project): void {
  downloadBlob(JSON.stringify(project, null, 2), `${fileStem(project)}.volt.json`, 'application/json');
}

function collectStyles(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) chunks.push(rule.cssText);
    } catch {
      // Cross-origin or not-yet-loaded stylesheet; skip it.
    }
  }
  return chunks.join('\n');
}

/**
 * Clone the live drawing without editor chrome. The hidden views stay mounted so this
 * works even while the BOM view is active.
 */
export function buildExportSvg(project: Project, kind: ExportKind): string {
  const source = document.getElementById(`${kind}-svg`) as SVGSVGElement | null;
  const bounds = kind === 'schematic' ? diagramBounds(project) : panelBounds(project);
  const width = Math.ceil(Math.max(kind === 'panel' ? 460 : 0, bounds.w));
  const height = Math.ceil(bounds.h);
  if (!source) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${bounds.x} ${bounds.y} ${width} ${height}"><rect x="${bounds.x}" y="${bounds.y}" width="${width}" height="${height}" fill="#f8fafc"/></svg>`;

  const clone = source.cloneNode(true) as SVGSVGElement;
  for (const element of Array.from(clone.querySelectorAll('[data-ui-only]'))) element.remove();
  const viewport = clone.querySelector(`#${kind}-viewport`);
  viewport?.removeAttribute('transform');
  clone.removeAttribute('style');
  clone.setAttribute('class', 'volt-export');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${width} ${height}`);
  clone.setAttribute('font-family', 'Inter, ui-sans-serif, system-ui, sans-serif');
  const description = document.createElementNS('http://www.w3.org/2000/svg', 'desc');
  description.textContent = `${project.name} · ${t('Functional diagram edited in Volt Studio. Drawing and inventory only, without electrical compliance validation.')}`;
  clone.insertBefore(description, clone.firstChild);
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `text{font-family:Inter,ui-sans-serif,system-ui,sans-serif}\n${collectStyles()}`;
  clone.insertBefore(style, clone.firstChild);
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', String(bounds.x));
  bg.setAttribute('y', String(bounds.y));
  bg.setAttribute('width', String(width));
  bg.setAttribute('height', String(height));
  bg.setAttribute('fill', '#f8fafc');
  if (viewport?.parentNode) viewport.parentNode.insertBefore(bg, viewport);
  else clone.appendChild(bg);
  return new XMLSerializer().serializeToString(clone);
}

export function exportSvg(project: Project, kind: ExportKind): void {
  downloadBlob(buildExportSvg(project, kind), `${fileStem(project)}-${exportSuffix(kind)}.svg`, 'image/svg+xml');
}

export async function exportPng(project: Project, kind: ExportKind): Promise<void> {
  const svg = buildExportSvg(project, kind);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(t('Image rendering failed.')));
      image.src = url;
    });
    const max = 8000;
    const ratio = Math.min(2, max / Math.max(image.width, image.height), Math.sqrt(20_000_000 / Math.max(1, image.width * image.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(image.width * ratio);
    canvas.height = Math.ceil(image.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t('Unable to create the PNG image.'));
    context.fillStyle = '#f8fafc';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(t('Unable to create the PNG image.')))), 'image/png');
    });
    downloadBlob(png, `${fileStem(project)}-${exportSuffix(kind)}.png`, 'image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A portable, read-only HTML report: diagram, panel and inventory in one file. */
export function buildHtmlReport(project: Project): string {
  const lang = getLanguage();
  const date = formatDate(project.modifiedAt, lang);
  const rows = bomRows(project);
  const stats = inventoryStats(project);
  const schematic = buildExportSvg(project, 'schematic');
  const panel = buildExportSvg(project, 'panel');
  const bom = rows
    .map(
      row => `<tr>
        <td><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.category)}</small></td>
        <td>${escapeHtml(row.tags.join(', '))}<small>${escapeHtml(row.locations.join(', '))}</small></td>
        <td>${escapeHtml([row.rating, row.voltage, row.power, row.capacity, row.curve].filter(Boolean).join(' · ') || '-')}</td>
        <td class="num">${row.quantity}</td>
        <td>${escapeHtml(row.reference || '-')}</td>
        <td class="num">${row.hasPrice ? `${fmtNumber(row.price, locale())} €` : '-'}</td>
        <td class="num">${row.hasPrice ? `${fmtNumber(row.price * row.quantity, locale())} €` : '-'}</td>
      </tr>`
    )
    .join('');
  const network = networkNodes(project)
    .map(node => {
      const def = definitionOf(project, node);
      return `<tr>
        <td><strong>${escapeHtml(node.label)}</strong><small>${escapeHtml(node.tag)} · ${escapeHtml(catalogName(def))}</small></td>
        <td class="mono">${escapeHtml(node.props.hostname || '-')}</td>
        <td class="mono">${escapeHtml(node.props.ip || '-')}</td>
        <td class="mono">${escapeHtml(node.props.mac || '-')}</td>
        <td>${escapeHtml(node.props.networkMode === 'static' ? t('Static') : 'DHCP')}${node.props.vlan ? ` · VLAN ${escapeHtml(node.props.vlan)}` : ''}</td>
      </tr>`;
    })
    .join('');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(project.name)} - Volt Studio</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f1f5f9; color: #0f172a; font-family: Inter, ui-sans-serif, system-ui, sans-serif; line-height: 1.5; }
  main { max-width: 1180px; margin: 0 auto; padding: 40px 28px 64px; }
  header { display: flex; justify-content: space-between; gap: 24px; align-items: flex-end; margin-bottom: 28px; }
  .eyebrow { margin: 0 0 6px; text-transform: uppercase; letter-spacing: .14em; font-size: 11px; font-weight: 700; color: #2563eb; }
  h1 { margin: 0 0 6px; font-size: 32px; letter-spacing: -.03em; }
  header p { margin: 0; color: #64748b; font-size: 13px; }
  .brand { text-align: right; font-size: 12px; color: #64748b; }
  .brand strong { display: block; color: #0f172a; font-size: 15px; }
  section { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 24px; margin-bottom: 22px; box-shadow: 0 8px 30px rgb(15 23 42 / .05); }
  h2 { margin: 0 0 4px; font-size: 20px; letter-spacing: -.02em; }
  .sub { margin: 0 0 18px; color: #64748b; font-size: 13px; }
  .drawing { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #f8fafc; }
  .drawing svg { display: block; width: 100%; height: auto; }
  .stats { display: flex; gap: 28px; flex-wrap: wrap; margin-bottom: 18px; }
  .stats strong { display: block; font-size: 24px; }
  .stats span { color: #64748b; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; text-transform: uppercase; letter-spacing: .06em; font-size: 10px; color: #64748b; padding: 10px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
  td { padding: 11px 12px; border-bottom: 1px solid #eef2f7; vertical-align: top; }
  td small { display: block; color: #64748b; margin-top: 2px; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  .scroll { overflow-x: auto; }
  footer { color: #64748b; font-size: 11px; text-align: center; margin-top: 28px; }
  @media print { body { background: #fff; } main { max-width: none; padding: 0; } section { box-shadow: none; border-color: #cbd5e1; break-inside: avoid; } }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <p class="eyebrow">${escapeHtml(t('Project inventory'))}</p>
      <h1>${escapeHtml(project.name)}</h1>
      <p>${escapeHtml(t('Functional installation diagram'))} · ${escapeHtml(t('Working document'))}</p>
    </div>
    <div class="brand"><strong>Volt Studio</strong><span>${escapeHtml(date)}</span></div>
  </header>
  <section>
    <h2>${escapeHtml(t('Installation diagram'))}</h2>
    <p class="sub">${escapeHtml(t('Functional installation diagram'))}</p>
    <div class="drawing">${schematic}</div>
  </section>
  <section>
    <h2>${escapeHtml(t(project.additionalBoards.length ? 'Electrical panels' : 'Electrical panel'))}</h2>
    <p class="sub">${escapeHtml(t('Device placement on the rails'))}</p>
    <div class="drawing">${panel}</div>
  </section>
  <section>
    <h2>${escapeHtml(t('Bill of materials'))}</h2>
    <p class="sub">${escapeHtml(t('All diagram and board equipment, without duplicates.'))}</p>
    <div class="stats">
      <div><strong>${stats.count}</strong><span>${escapeHtml(t('components'))}</span></div>
      <div><strong>${stats.networkCount}</strong><span>${escapeHtml(t('network devices'))}</span></div>
      <div><strong>${fmtNumber(stats.total, locale())} €</strong><span>${stats.priced} / ${stats.count} ${escapeHtml(t('prices entered'))}</span></div>
    </div>
    <div class="scroll"><table>
      <thead><tr><th>${escapeHtml(t('Component'))}</th><th>${escapeHtml(t('Tags / rooms'))}</th><th>${escapeHtml(t('Specifications per item'))}</th><th class="num">${escapeHtml(t('Qty'))}</th><th>${escapeHtml(t('Reference'))}</th><th class="num">${escapeHtml(t('Unit price'))}</th><th class="num">${escapeHtml(t('Total'))}</th></tr></thead>
      <tbody>${bom || `<tr><td colspan="7">${escapeHtml(t('No equipment to display'))}</td></tr>`}</tbody>
    </table></div>
  </section>
  ${network ? `<section>
    <h2>${escapeHtml(t('Network · IP / MAC'))}</h2>
    <div class="scroll"><table>
      <thead><tr><th>${escapeHtml(t('Device'))}</th><th>${escapeHtml(t('Hostname'))}</th><th>${escapeHtml(t('IP address'))}</th><th>${escapeHtml(t('MAC address'))}</th><th>${escapeHtml(t('Addressing / VLAN'))}</th></tr></thead>
      <tbody>${network}</tbody>
    </table></div>
  </section>` : ''}
  <footer>Volt Studio · ${escapeHtml(t('Drawing and inventory. The diagram does not size protective devices or certify installation compliance.'))}</footer>
</main>
</body>
</html>`;
}

export function exportHtmlReport(project: Project): void {
  downloadBlob(buildHtmlReport(project), `${fileStem(project)}-${getLanguage() === 'es' ? 'informe' : 'report'}.html`, 'text/html;charset=utf-8');
}
