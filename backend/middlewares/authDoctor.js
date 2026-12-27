import { requireRole } from './access.js'

export const authDoctor = requireRole('doctor', 'dtoken')
