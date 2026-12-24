import api from '../api/axios'

/**
 * Download an authenticated binary file (PDF, XLSX, CSV) using axios JWT header.
 */
export async function downloadFile(url, fallbackFilename) {
  const response = await api.get(url, { responseType: 'blob' })
  const disposition = response.headers['content-disposition'] || ''
  const match = disposition.match(/filename="?([^";]+)"?/i)
  const filename = match ? match[1] : fallbackFilename

  const blob = new Blob([response.data], { type: response.headers['content-type'] || 'application/octet-stream' })
  const objectUrl = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(objectUrl)
}

/**
 * Resolve the backend origin from VITE_API_URL (strips trailing /api/v1) so
 * cross-domain downloads from /uploads/... target the API host rather than the SPA host.
 */
export function getApiOrigin() {
  const apiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
  if (!apiUrl) return ''
  return apiUrl.replace(/\/api\/v1$/i, '')
}

/**
 * Download a protected file stored under /uploads/:folder/:filename using
 * the Bearer JWT header via Axios (works when frontend & backend are on different domains).
 */
export async function downloadUploadFile(filePath, fallbackFilename) {
  const normalized = String(filePath || '').replace(/\\/g, '/')
  const match = normalized.match(/\/uploads\/(audit-documents|capa-evidence)\/([^/?#]+)/i)
  if (!match) {
    throw new Error('Invalid upload file path')
  }
  const relativePath = `/uploads/${match[1]}/${match[2]}`
  const targetUrl = `${getApiOrigin()}${relativePath}`
  return downloadFile(targetUrl, fallbackFilename || match[2])
}
