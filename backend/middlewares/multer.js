import multer from 'multer'

const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 16 }
})

export default {
    single(name) {
        return (req, res, next) => parser.single(name)(req, res, error => {
            if (error) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: 'Invalid upload or image exceeds 5 MB' })
            if (req.file) {
                const { buffer, mimetype } = req.file
                const jpeg = mimetype === 'image/jpeg' && buffer.subarray(0, 3).toString('hex') === 'ffd8ff'
                const png = mimetype === 'image/png' && buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
                const webp = mimetype === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'
                if (!(jpeg || png || webp)) return res.status(400).json({ success: false, message: 'Choose a JPEG, PNG or WebP image' })
            }
            next()
        })
    }
}
