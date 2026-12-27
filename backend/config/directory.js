import redis from './redis.js'

export async function invalidateDirectory() {
    if (!redis.isReady) return
    try {
        await redis.del('all_doctors')
    } catch {
        console.warn('Doctor directory cache invalidation failed')
    }
}
