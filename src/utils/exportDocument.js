import { DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import { formatDate } from './formatDate'

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function calcAgeForExport(birthDateDDMMYYYY) {
  if (!birthDateDDMMYYYY || !/^\d{2}\/\d{2}\/\d{4}$/.test(birthDateDDMMYYYY)) return null
  const [d, m, y] = birthDateDDMMYYYY.split('/').map(Number)
  const birth = new Date(y, m - 1, d)
  const now = new Date()
  if (isNaN(birth.getTime()) || birth > now) return null
  let years = now.getFullYear() - birth.getFullYear()
  let months = now.getMonth() - birth.getMonth()
  if (now.getDate() < birth.getDate()) months--
  if (months < 0) { years--; months += 12 }
  if (years < 0) return null
  if (years === 0) return `${months} חודשים`
  if (months === 0) return `${years} שנים`
  return `${years} שנים ו-${months} חודשים`
}

function buildPrintableHtml({ doc, patient, clinicianName, licenseNumber, clinicianTitle, clinicianClinic, clinicianAddress, clinicianPhone, clinicianLogo, localPatientName, localDetails, treatmentPeriod }) {
  const d = localDetails ?? {}
  const name = localPatientName || d.name || ''
  const title = DOCUMENT_TYPE_CONFIG[doc.documentType]?.label ?? 'מסמך קליני'
  const approvedDate = doc.approvedAt ? formatDate(doc.approvedAt) : formatDate(doc.createdAt)

  const hearingStr = [d.hearingTestDate, d.hearingTestResult].filter(Boolean).join(' ') || null
  const ageStr = calcAgeForExport(d.birthDate)
  const BLANK = '____'
  const hasMF = Boolean(d.motherName?.trim() || d.fatherName?.trim())

  // Always prints the row — an empty value shows ____ so the clinician can fill it by hand.
  function infoLine(label, value) {
    const v = value && String(value).trim() ? escapeHtml(value) : BLANK
    return `<tr><td class="il"><strong>${label}:</strong></td><td class="iv">${v}</td></tr>`
  }
  // Optional rows (only when they have content)
  function optLine(label, value) {
    if (!value || !String(value).trim()) return ''
    return `<tr><td class="il"><strong>${label}:</strong></td><td class="iv">${escapeHtml(value)}</td></tr>`
  }

  const infoRows = [
    infoLine('שם המטופל/ת', name),
    infoLine('ת.ז.', d.idNumber),
    infoLine('תאריך לידה', d.birthDate),
    infoLine('גיל', ageStr),
    infoLine('קופת חולים', d.healthFund),
    // legacy single "parent names" field is shown only when mother/father were never filled
    !hasMF && d.parentNames?.trim() ? infoLine('שמות הורים', d.parentNames) : '',
    hasMF || !d.parentNames?.trim() ? infoLine('שם האם', d.motherName) : '',
    hasMF || !d.parentNames?.trim() ? infoLine('שם האב', d.fatherName) : '',
    infoLine('טלפון', d.phone),
    infoLine('כתובת', d.address),
    infoLine('תקופת טיפול', treatmentPeriod),
    optLine('קבוצת גיל', patient?.ageRange),
    optLine('תחום טיפול', patient?.treatmentArea),
    optLine('גורם מפנה', d.referralSource),
    optLine('סוג מסגרת', d.frameworkType),
    optLine('בדיקת שמיעה', hearingStr),
  ].filter(Boolean).join('\n')

  const sectionsHtml = (doc.sections ?? [])
    .map((s) => {
      const bodyHtml = escapeHtml(s.text || '').replace(/\n/g, '<br/>')
      let append = ''
      if (/אבחנ/.test(s.label) && d.additionalDiagnoses) {
        append = `<p class="inline-note"><strong>אבחונים נוספים:</strong> ${escapeHtml(d.additionalDiagnoses).replace(/\n/g, '<br/>')}</p>`
      }
      if (/המלצ/.test(s.label) && d.frameworkRecommendations) {
        append = `<p class="inline-note"><strong>המלצות למסגרת:</strong> ${escapeHtml(d.frameworkRecommendations).replace(/\n/g, '<br/>')}</p>`
      }
      return `<section class="section"><h2>${escapeHtml(s.label)}</h2><div class="body">${bodyHtml}</div>${append}</section>`
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)} — ${escapeHtml(patient?.displayCode ?? '')}</title>
<style>
  @page { size: A4; margin: 20mm 20mm 22mm 20mm; }
  body {
    font-family: 'David', 'Arial', 'Segoe UI', Tahoma, sans-serif;
    direction: rtl;
    text-align: right;
    color: #1a1a2e;
    line-height: 1.75;
    font-size: 12pt;
    margin: 0;
    padding: 0;
    background: #ffffff;
  }
  .page { max-width: 700px; margin: 0 auto; padding: 20px 10px; }
  .top-row {
    display: flex;
    justify-content: space-between;
    font-size: 10pt;
    color: #64748b;
    margin-bottom: 12px;
  }
  h1 {
    text-align: center;
    font-size: 18pt;
    color: #1e1b4b;
    margin: 0 0 16px 0;
    font-weight: bold;
    letter-spacing: 0.02em;
  }
  .patient-info {
    margin-bottom: 22px;
  }
  .patient-info table { width: 100%; border-collapse: collapse; border: none; }
  .patient-info td { padding: 2px 0; font-size: 11pt; color: #334155; vertical-align: top; border: none; background: none; }
  .patient-info td.il { width: 38%; font-weight: normal; color: #475569; }
  .patient-info td.iv { width: 62%; color: #1a1a2e; }
  .patient-info strong { color: #1e1b4b; font-weight: 600; }
  .section { margin-bottom: 22px; page-break-inside: avoid; }
  .section h2 {
    font-size: 13pt;
    color: #1e1b4b;
    font-weight: bold;
    margin: 0 0 7px 0;
    padding-bottom: 3px;
    border-bottom: 1px solid #e2e8f0;
  }
  .section .body {
    font-size: 11.5pt;
    color: #1a1a2e;
    line-height: 1.8;
  }
  .inline-note {
    margin: 10px 0 0 0;
    font-size: 11pt;
    color: #334155;
    padding-top: 8px;
    border-top: 1px dashed #e2e8f0;
  }
  .signature {
    margin-top: 32px;
    padding-top: 16px;
    border-top: 1px solid #e2e8f0;
    page-break-inside: avoid;
    font-size: 11.5pt;
    line-height: 1.7;
  }
  .sig-name { font-weight: bold; font-size: 12pt; margin-bottom: 2px; }
  .sig-role { font-size: 10.5pt; color: #475569; }
  .sig-line {
    display: inline-block;
    width: 160px;
    border-bottom: 1px solid #334155;
    margin-top: 28px;
    vertical-align: bottom;
  }
  .footer-note {
    margin-top: 20px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
    font-size: 9pt;
    color: #94a3b8;
    text-align: center;
  }
</style>
</head>
<body>
  <div class="page">
    ${clinicianLogo ? `<div style="text-align:right;margin-bottom:14px;"><img src="${clinicianLogo}" alt="לוגו" style="max-height:60px;max-width:200px;object-fit:contain;" /></div>` : ''}
    <div class="top-row">
      <span>בס"ד</span>
      <span>תאריך: ${escapeHtml(approvedDate)}</span>
    </div>
    <h1>${escapeHtml(title)}</h1>
    <div class="patient-info">
      <table>${infoRows}</table>
    </div>
    ${sectionsHtml}
    <div class="signature">
      <div>בברכה,</div>
      <div class="sig-name">${clinicianName ? escapeHtml(clinicianName) : '_______________________'}</div>
      ${clinicianTitle ? `<div class="sig-role">${escapeHtml(clinicianTitle)}</div>` : '<div class="sig-role">קלינאית תקשורת</div>'}
      ${licenseNumber ? `<div class="sig-role">מ.ר. ${escapeHtml(licenseNumber)}</div>` : ''}
      ${clinicianClinic ? `<div class="sig-role">${escapeHtml(clinicianClinic)}</div>` : ''}
      ${clinicianAddress ? `<div class="sig-role">${escapeHtml(clinicianAddress)}</div>` : ''}
      ${clinicianPhone ? `<div class="sig-role">${escapeHtml(clinicianPhone)}</div>` : ''}
      <div>
        <span class="sig-line">&nbsp;</span>
        <span style="font-size:9pt;color:#64748b;margin-right:6px;">חתימה וחותמת</span>
      </div>
    </div>
  </div>
</body>
</html>`
}

export function downloadDocumentAsWord({ doc, patient, clinicianName, licenseNumber, clinicianTitle, clinicianClinic, clinicianAddress, clinicianPhone, clinicianLogo, localPatientName, localDetails, treatmentPeriod }) {
  const html = buildPrintableHtml({ doc, patient, clinicianName, licenseNumber, clinicianTitle, clinicianClinic, clinicianAddress, clinicianPhone, clinicianLogo, localPatientName, localDetails, treatmentPeriod })
  const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="he">${html.slice(html.indexOf('<head>'))}`
  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = window.document.createElement('a')
  const safeCode = (patient?.displayCode ?? 'doc').replace(/[^\w\u0590-\u05ff-]+/g, '_')
  const typeTag = doc.documentType ?? 'doc'
  a.href = url
  a.download = `${typeTag}-${safeCode}-v${doc.version}.doc`
  a.click()
  URL.revokeObjectURL(url)
}

export function printDocumentAsPdf({ doc, patient, clinicianName, licenseNumber, clinicianTitle, clinicianClinic, clinicianAddress, clinicianPhone, clinicianLogo, localPatientName, localDetails, treatmentPeriod }) {
  const html = buildPrintableHtml({ doc, patient, clinicianName, licenseNumber, clinicianTitle, clinicianClinic, clinicianAddress, clinicianPhone, clinicianLogo, localPatientName, localDetails, treatmentPeriod })
  const win = window.open('', '_blank', 'width=820,height=950')
  if (!win) {
    throw new Error('הדפדפן חסם חלון קופץ — אפשרי חלונות קופצים או הורידי ל-Word')
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
  }, 300)
}
