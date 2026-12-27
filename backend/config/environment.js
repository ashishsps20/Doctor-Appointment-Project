export function validateEnvironment(env) {
    const missing = ['MONGOOSE_URI', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'REDIS_URL']
        .filter(name => !env[name]?.trim())
    if (missing.length) throw new Error('Missing configuration: ' + missing.join(', '))
    const port = Number(env.PORT || env.port || 4000)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API port')
    return port
}
