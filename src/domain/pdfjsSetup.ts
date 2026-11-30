import * as pdfjsLib from 'pdfjs-dist';

let configured = false;

export function getPdfJs() {
  if (!configured && typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.js',
      import.meta.url
    ).toString();
    configured = true;
  }
  return pdfjsLib;
}

export async function openPdfDocument(data: Uint8Array) {
  const pdfjs = getPdfJs();
  const isBrowser = typeof window !== 'undefined';
  // Pass a copy of the Uint8Array because pdf.js Worker transfers & detaches ArrayBuffers!
  const cloned = new Uint8Array(data.byteLength);
  cloned.set(data);

  const docParams: Parameters<typeof pdfjs.getDocument>[0] & { disableWorker?: boolean } = {
    data: cloned,
    disableWorker: !isBrowser,
    isEvalSupported: false,
  };
  const loadingTask = pdfjs.getDocument(docParams);
  return loadingTask.promise;
}
