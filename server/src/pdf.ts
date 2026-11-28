import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';
import type { Response } from 'express';

const VERT = '#0F5C4C';
const ENCRE = '#1B2A2F';
const GRIS = '#5B6B70';

export function formatMontant(v: number, devise: string) {
  const s = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  return `${s.replace(/ | /g, ' ')} ${devise}`;
}
const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

async function code128(texte: string, hauteur = 12): Promise<Buffer> {
  return bwipjs.toBuffer({ bcid: 'code128', text: texte, scale: 3, height: hauteur, includetext: false });
}

function envoyer(res: Response, doc: PDFKit.PDFDocument, nom: string) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${nom}.pdf"`);
  doc.pipe(res);
  doc.end();
}

/** Facture / reçu de vente. Mention « Document non fiscal » tant qu'aucune normalisation n'est intégrée. */
export async function factureVentePdf(res: Response, vente: any, devise: string) {
  const f = vente.facture;
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Facture ${f.numero_facture}` } });

  doc.rect(0, 0, doc.page.width, 6).fill(VERT);
  doc.fillColor(VERT).font('Helvetica-Bold').fontSize(20).text('TrustPharma', 48, 40);
  doc.fillColor(GRIS).font('Helvetica').fontSize(9).text('Grossiste pharmaceutique', 48, 64);

  doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(14).text(`Facture ${f.numero_facture}`, 300, 40, { width: 247, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor(GRIS)
    .text(`Date : ${formatDate(f.date_facture)}`, 300, 60, { width: 247, align: 'right' })
    .text(`Vente : ${vente.reference_commande}`, { width: 247, align: 'right' })
    .text(`Vendeur : ${vente.vendeur_nom || vente.vendeur}`, { width: 247, align: 'right' });

  const yClient = 120;
  doc.fillColor(GRIS).fontSize(8).text('Facturé à', 48, yClient);
  doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(11).text(vente.client || 'Client comptoir', 48, yClient + 12);
  doc.font('Helvetica').fontSize(9).fillColor(GRIS);
  if (vente.code_client) doc.text(vente.code_client);
  if (vente.client_adresse) doc.text(vente.client_adresse);
  if (vente.numero_agrement) doc.text(`Agrément : ${vente.numero_agrement}`);
  if (vente.reference_ordonnance) doc.text(`Ordonnance : ${vente.reference_ordonnance} — ${vente.prescripteur ?? ''}`);

  let y = 210;
  const cols = [48, 140, 330, 380, 450];
  doc.rect(48, y - 6, 499, 20).fill('#E7EFEC');
  doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(8.5);
  ['Code', 'Désignation / lots', 'Qté', 'P.U.', 'Montant'].forEach((t, i) =>
    doc.text(t, cols[i], y, { width: i >= 2 ? (i === 4 ? 97 : 60) : 190, align: i >= 2 ? 'right' : 'left' }));
  y += 22;
  doc.font('Helvetica').fontSize(8.5);
  for (const l of vente.lignes) {
    const lots = (l.lots as any[]).map((x) => `${x.numero_lot} (${x.quantite}, pér. ${formatDate(x.date_peremption)})`).join(', ');
    doc.fillColor(ENCRE).text(l.code_produit, cols[0], y, { width: 90 });
    doc.text(l.designation, cols[1], y, { width: 185 });
    const hDesign = doc.heightOfString(l.designation, { width: 185 });
    doc.fillColor(GRIS).fontSize(7.5).text(lots || '—', cols[1], y + hDesign + 1, { width: 185 });
    const h = hDesign + doc.heightOfString(lots || '—', { width: 185 }) + 4;
    doc.fontSize(8.5).fillColor(ENCRE)
      .text(String(l.quantite), cols[2], y, { width: 40, align: 'right' })
      .text(formatMontant(l.prix_unitaire, ''), cols[3] - 10, y, { width: 70, align: 'right' })
      .text(formatMontant(l.montant_ligne, devise), cols[4], y, { width: 97, align: 'right' });
    if (l.remise > 0) doc.fillColor(GRIS).fontSize(7.5).text(`remise ${formatMontant(l.remise, '')}`, cols[4], y + 11, { width: 97, align: 'right' }).fontSize(8.5);
    y += Math.max(h, 22) + 6;
    doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor('#DDE5E2').lineWidth(0.5).stroke();
    if (y > 700) { doc.addPage(); y = 60; }
  }

  y += 8;
  const ligneTotal = (label: string, val: string, gras = false) => {
    doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').fontSize(gras ? 11 : 9).fillColor(ENCRE)
      .text(label, 330, y, { width: 110, align: 'right' }).text(val, 440, y, { width: 107, align: 'right' });
    y += gras ? 18 : 14;
  };
  ligneTotal('Total HT', formatMontant(f.montant_ht, devise));
  ligneTotal(`TVA ${f.taux_tva} %`, formatMontant(f.montant_ttc - f.montant_ht, devise));
  ligneTotal('Total TTC', formatMontant(f.montant_ttc, devise), true);
  ligneTotal('Déjà payé', formatMontant(vente.montant_paye, devise));
  ligneTotal('Reste à payer', formatMontant(vente.reste_a_payer, devise), true);

  if (vente.paiements.length) {
    y += 10;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(ENCRE).text('Paiements', 48, y);
    y += 14;
    doc.font('Helvetica').fontSize(8.5).fillColor(GRIS);
    for (const p of vente.paiements) {
      doc.text(`${formatDate(p.date_paiement)}  ${p.reference_paiement}  ${p.mode}${p.reference_externe ? ` (${p.reference_externe})` : ''}  ${formatMontant(p.montant, devise)}${p.statut === 'ANNULÉ' ? '  — annulé' : ''}`, 48, y);
      y += 12;
    }
  }

  if (f.statut === 'ANNULÉE') {
    doc.save().rotate(-30, { origin: [300, 420] }).fillColor('#B42318').opacity(0.18).font('Helvetica-Bold').fontSize(80)
      .text('ANNULÉE', 120, 380).restore();
  }

  const png = await code128(f.numero_facture, 8);
  doc.image(png, 48, 750, { height: 26 });
  doc.fillColor(GRIS).font('Helvetica').fontSize(7.5)
    .text('Document non fiscal — facture non normalisée, émise par le MVP TrustPharma.', 200, 752, { width: 347, align: 'right' })
    .text('Les lots indiqués permettent la traçabilité en cas de rappel.', 200, 764, { width: 347, align: 'right' });

  envoyer(res, doc, f.numero_facture);
}

/** Étiquette de lot (4.4) : code-barres du lot, code produit, nom, péremption, emplacement. 100 × 50 mm. */
export async function etiquetteLotPdf(res: Response, lot: any) {
  const mm = 72 / 25.4;
  const doc = new PDFDocument({ size: [100 * mm, 50 * mm], margin: 0, info: { Title: lot.numero_lot } });
  const png = await code128(lot.numero_lot, 10);
  doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(9).text(lot.designation, 4 * mm, 3 * mm, { width: 92 * mm, height: 10 * mm, ellipsis: true });
  doc.font('Helvetica').fontSize(7.5).fillColor(GRIS).text(lot.code_produit, 4 * mm, 8 * mm);
  doc.image(png, 4 * mm, 12 * mm, { width: 70 * mm, height: 16 * mm });
  doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(11).text(lot.numero_lot, 4 * mm, 30 * mm);
  doc.font('Helvetica').fontSize(8).fillColor(ENCRE)
    .text(`Péremption : ${formatDate(lot.date_peremption)}`, 4 * mm, 37 * mm)
    .text(`Emplacement : ${lot.code_emplacement ?? 'non affecté'}`, 4 * mm, 42 * mm);
  if (lot.numero_lot_fabricant) doc.fontSize(7).fillColor(GRIS).text(`Lot fabricant : ${lot.numero_lot_fabricant}`, 55 * mm, 37 * mm, { width: 42 * mm, align: 'right' });
  envoyer(res, doc, lot.numero_lot);
}
