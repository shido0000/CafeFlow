import PDFDocument from 'pdfkit';
import type { DatabaseSchema } from './store.ts';
import { saveDb, uuid } from './store.ts';

export function nextInvoiceNumber(db: DatabaseSchema): string {
  const anio = new Date().getFullYear();
  let contador = db.contadoresFactura.find((c) => c.anio === anio);
  if (!contador) {
    contador = {
      id: uuid(),
      anio,
      ultimo: 0,
      updatedAt: new Date().toISOString(),
    };
    db.contadoresFactura.push(contador);
  }
  contador.ultimo += 1;
  contador.updatedAt = new Date().toISOString();
  saveDb();
  return `${anio}-${String(contador.ultimo).padStart(4, '0')}`;
}

export function buildInvoicePdfBuffer(
  db: DatabaseSchema,
  pagoId: string
): Promise<{ buffer: Buffer; numeroFactura: string }> {
  const pago = db.pagosSuscripcion.find((p) => p.id === pagoId);
  if (!pago) throw new Error('Pago no encontrado');

  if (!pago.numeroFactura) {
    pago.numeroFactura = nextInvoiceNumber(db);
    saveDb();
  }

  const numeroFactura = pago.numeroFactura;
  const negocio = db.negocios.find((n) => n.id === pago.negocioId);
  const sub = db.suscripciones.find((s) => s.id === pago.suscripcionId);
  const plan = sub ? db.planes.find((p) => p.id === sub.planId) : undefined;

  const emisorNombre = process.env.EMISOR_NOMBRE || 'CafeFlow Software S.L.';
  const emisorDireccion = process.env.EMISOR_DIRECCION || 'Av. Principal 100, Oficina 4B';
  const emisorEmail = process.env.EMISOR_EMAIL || 'facturacion@cafeflow.com';
  const emisorTelefono = process.env.EMISOR_TELEFONO || '+1 555-0100';
  const emisorNif = process.env.EMISOR_NIF || 'B-12345678';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), numeroFactura }));
    doc.on('error', reject);

    // Header
    doc.fontSize(22).fillColor('#0f766e').text('CafeFlow', 50, 48);
    doc.fontSize(10).fillColor('#475569').text(emisorNombre, 50, 76);
    doc.text(emisorDireccion, 50, 90);
    doc.text(`${emisorEmail} · ${emisorTelefono}`, 50, 104);
    doc.text(`NIF / Tax ID: ${emisorNif}`, 50, 118);

    doc.fontSize(18).fillColor('#0f172a').text('FACTURA', 360, 48, { align: 'right' });
    doc.fontSize(11).fillColor('#334155').text(`N.º ${numeroFactura}`, 360, 74, { align: 'right' });
    doc.fontSize(10).text(`Fecha: ${new Date(pago.createdAt).toLocaleDateString('es-ES')}`, 360, 92, { align: 'right' });
    doc.text(`Estado: ${pago.estado.toUpperCase()}`, 360, 108, { align: 'right' });

    doc.moveTo(50, 148).lineTo(545, 148).strokeColor('#cbd5e1').stroke();

    // Cliente
    doc.fontSize(10).fillColor('#64748b').text('FACTURADO A', 50, 168);
    doc.fontSize(13).fillColor('#0f172a').text(negocio?.nombre || 'Cliente CafeFlow', 50, 184);
    doc.fontSize(10).fillColor('#475569').text(`Tipo: ${negocio?.tipoNegocio || '-'} · Moneda base: ${negocio?.moneda || pago.moneda}`, 50, 202);
    if (pago.referenciaExterna) {
      doc.text(`Referencia de pago: ${pago.referenciaExterna}`, 50, 218);
    }

    // Table header
    const tableTop = 262;
    doc.rect(50, tableTop, 495, 28).fill('#f1f5f9');
    doc.fillColor('#0f172a').fontSize(10);
    doc.text('Concepto / Plan', 62, tableTop + 9);
    doc.text('Periodo', 260, tableTop + 9);
    doc.text('Método', 365, tableTop + 9);
    doc.text('Monto', 455, tableTop + 9, { width: 80, align: 'right' });

    const rowY = tableTop + 38;
    const periodoLabel = plan?.tipoPeriodo === 'unico'
      ? 'Licencia única'
      : sub?.periodoInicio && sub?.periodoFin
      ? `${new Date(sub.periodoInicio).toLocaleDateString('es-ES')} - ${new Date(sub.periodoFin).toLocaleDateString('es-ES')}`
      : plan?.tipoPeriodo || 'Mensual';

    doc.fillColor('#334155').fontSize(10);
    doc.text(`Suscripción Plan ${plan?.nombre || 'CafeFlow'}`, 62, rowY);
    doc.text(periodoLabel, 260, rowY, { width: 100 });
    doc.text(pago.metodo.toUpperCase(), 365, rowY);
    const formatted = new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: pago.moneda || 'USD',
    }).format(Number(pago.monto));
    doc.text(formatted, 455, rowY, { width: 80, align: 'right' });

    doc.moveTo(50, rowY + 34).lineTo(545, rowY + 34).strokeColor('#e2e8f0').stroke();

    // Total
    doc.fontSize(12).fillColor('#0f172a').text('TOTAL PAGADO', 340, rowY + 52);
    doc.fontSize(14).fillColor('#0f766e').text(formatted, 445, rowY + 50, { width: 90, align: 'right' });

    // Footer
    doc.fontSize(10).fillColor('#64748b').text('Gracias por su compra.', 50, 740, { align: 'center', width: 495 });
    doc.fontSize(9).text('Documento generado electrónicamente por CafeFlow.', 50, 756, { align: 'center', width: 495 });

    doc.end();
  });
}
