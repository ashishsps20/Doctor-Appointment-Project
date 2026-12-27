import { requireRole } from './access.js'

export const authAdmin = requireRole('admin', 'atoken')
