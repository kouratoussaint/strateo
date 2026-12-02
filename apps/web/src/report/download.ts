import { buildReport, type ReportInput } from './model';
import { renderReportPdf } from './render-pdf';

async function asset(path: string): Promise<Uint8Array> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok) throw new Error(`Ressource du rapport indisponible : ${path}`);
  return new Uint8Array(await res.arrayBuffer());
}

export type ReportLogos = { readonly client: Uint8Array | null; readonly preparer: Uint8Array | null };

/** Génère le rapport sur l'appareil (aucune donnée envoyée) et lance son téléchargement. */
export async function downloadReport(
  input: ReportInput,
  logos: ReportLogos = { client: null, preparer: null },
): Promise<{ fileName: string; bytes: number }> {
  const [regular, semibold, symbol] = await Promise.all([asset('pdf/Inter-Regular.ttf'), asset('pdf/Inter-SemiBold.ttf'), asset('pdf/symbole.png')]);
  const model = buildReport(input);
  const pdf = await renderReportPdf(
    model,
    { regular, semibold, symbol, clientLogo: logos.client, preparerLogo: logos.preparer },
    input.generatedAt,
  );
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = model.fileName;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return { fileName: model.fileName, bytes: pdf.byteLength };
}
