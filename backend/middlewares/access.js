import jwt from 'jsonwebtoken'

export function issueToken(id, role) {
    return jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: '15m', algorithm: 'HS256' })
}

export function requireRole(role, header) {
    return (req, res, next) => {
        const bearer = req.get('Authorization')?.match(/^Bearer (\S+)$/i)
        try {
            const claims = jwt.verify(bearer?.[1] || req.get(header), process.env.JWT_SECRET, { algorithms: ['HS256'] })
            if (!claims.exp || typeof claims.id !== 'string' || !claims.role) {
                return res.status(401).json({ success: false, message: 'Please sign in again' })
            }
            if (claims.role !== role) return res.status(403).json({ success: false, message: 'Access denied' })
            req.identity = { id: claims.id, role }
        } catch {
            return res.status(401).json({ success: false, message: 'Please sign in again' })
        }
        next()
    }
}
