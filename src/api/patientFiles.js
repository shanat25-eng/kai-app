import { supabase } from './supabaseClient'
import { logAction } from './auditLog'

export const FILE_CATEGORIES = ['הסכמת הורים', 'אבחון', 'בדיקות', 'סיכום טיפול', 'אחר']
export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // docx
  'application/msword', // doc
  'text/plain', // txt
  'image/jpeg',
  'image/png',
  'image/webp',
]
export const MAX_FILE_BYTES = 10 * 1024 * 1024 // 10 MB

function toApp(row) {
  return {
    id: row.id,
    patientId: row.patient_id,
    clinicianId: row.clinician_id,
    fileName: row.file_name,
    filePath: row.file_path,
    category: row.category,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    source: row.source ?? 'clinician',
    uploadedAt: row.uploaded_at,
  }
}

/** Returns all files for a patient, newest first. Returns [] on error (migration pending). */
export async function listPatientFiles(patientId) {
  const { data, error } = await supabase
    .from('patient_files')
    .select('*')
    .eq('patient_id', patientId)
    .order('uploaded_at', { ascending: false })

  if (error) {
    console.warn('kai: patient_files query failed', error.message)
    return []
  }
  return data.map(toApp)
}

/** True if the patient has at least one file in category "הסכמת הורים". */
export async function hasConsentFile(patientId) {
  const { data, error } = await supabase
    .from('patient_files')
    .select('id')
    .eq('patient_id', patientId)
    .eq('category', 'הסכמת הורים')
    .limit(1)
  if (error) return false
  return (data?.length ?? 0) > 0
}

/**
 * Uploads a file to storage and inserts a metadata row.
 * @param {string} patientId
 * @param {string} displayCode  — used in the storage path (anon code, not name)
 * @param {string} clinicianId
 * @param {File}   file
 * @param {string} category     — one of FILE_CATEGORIES
 */
export async function uploadPatientFile(patientId, displayCode, clinicianId, file, category) {
  if (!ALLOWED_MIME_TYPES.includes(file.type)) throw new Error('סוג קובץ לא נתמך')
  if (file.size > MAX_FILE_BYTES) throw new Error('הקובץ גדול מדי (מקסימום 10MB)')

  const ext = file.name.split('.').pop().toLowerCase()
  const storagePath = `${clinicianId}/${patientId}/${crypto.randomUUID()}.${ext}`

  const { error: uploadErr } = await supabase.storage
    .from('patient-files')
    .upload(storagePath, file, { upsert: false })
  if (uploadErr) throw uploadErr

  const { data: row, error: insertErr } = await supabase
    .from('patient_files')
    .insert({
      patient_id: patientId,
      clinician_id: clinicianId,
      file_name: file.name,
      file_path: storagePath,
      category,
      file_size: file.size,
      mime_type: file.type,
      source: 'clinician',
    })
    .select()
    .single()
  if (insertErr) {
    // Clean up the uploaded file if the DB insert failed
    await supabase.storage.from('patient-files').remove([storagePath])
    throw insertErr
  }

  await logAction({ clinicianId, actionType: 'file_uploaded', entityType: 'Patient', entityId: patientId })
  return toApp(row)
}

/**
 * Downloads a patient file from storage and returns it as a Blob.
 * Used to extract text from selected prior documents at generation time.
 */
export async function getPatientFileBlob(filePath, fileName) {
  const { data, error } = await supabase.storage.from('patient-files').createSignedUrl(filePath, 60)
  if (error || !data?.signedUrl) throw new Error(`לא ניתן לקבל גישה לקובץ: ${fileName}`)
  const response = await fetch(data.signedUrl)
  if (!response.ok) throw new Error(`הורדת הקובץ נכשלה: ${fileName}`)
  return response.blob()
}

/** Deletes both the storage object and the metadata row. */
export async function deletePatientFile(fileRecord, clinicianId) {
  await supabase.storage.from('patient-files').remove([fileRecord.filePath])

  const { error } = await supabase
    .from('patient_files')
    .delete()
    .eq('id', fileRecord.id)
  if (error) throw error

  await logAction({
    clinicianId,
    actionType: 'file_deleted',
    entityType: 'Patient',
    entityId: fileRecord.patientId,
  })
}
