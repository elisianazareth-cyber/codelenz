import type { Report } from '../types/api';

const pdfText = (value: string) => value
  .normalize('NFKD')
  .replace(/[^\x20-\x7E]/g, '?')
  .replace(/([\\()])/g, '\\$1');

export function downloadValidationReportPdf(report: Report, filename = 'codelenz-validation-report.pdf') {
  const lines = [
    'CodeLenz - Final Validation Report',
    '',
    `Summary: ${report.summary}`,
    `Reliability score: ${report.reliability_score}%`,
    `Diversity score: ${report.diversity_score}%`,
    `Validated tasks: ${report.per_task_results.length}`,
    '',
    'Task results',
  ];
  report.per_task_results.forEach((result) => {
    lines.push(`${result.task_id}: ${result.passed ? 'PASSED' : 'FAILED'}; ${result.tests_passed}/${result.tests_total} tests; ${result.runtime_ms} ms`);
    result.errors.forEach((error) => lines.push(`  Diagnostic: ${error}`));
  });
  const wrapped = lines.flatMap((line) => {
    if (line.length <= 92) return [line];
    const parts: string[] = [];
    for (let i = 0; i < line.length; i += 92) parts.push(line.slice(i, i + 92));
    return parts;
  });
  const pageLines = Array.from({ length: Math.max(1, Math.ceil(wrapped.length / 48)) }, (_, page) => wrapped.slice(page * 48, (page + 1) * 48));
  const pageIds = pageLines.map((_, index) => 4 + index * 2);
  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pageLines.forEach((page, index) => {
    const pageId = pageIds[index];
    const stream = ['BT', '/F1 10 Tf', '48 790 Td', '14 TL', ...page.flatMap((line, lineIndex) => [lineIndex ? 'T*' : '', `(${pdfText(line)}) Tj`]).filter(Boolean), 'ET'].join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
