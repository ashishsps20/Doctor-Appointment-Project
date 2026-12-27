import { requireRole } from './access.js'

export const authUser = requireRole('patient', 'token')
